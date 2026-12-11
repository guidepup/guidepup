import { createServer, Server, TLSSocket } from "tls";
import { dirname, join } from "path";
import { ERR_NVDA_CANNOT_CONNECT, ERR_NVDA_NOT_INSTALLED } from "../errors";
import { existsSync, readFileSync } from "fs";
import { NVDA_HOST, NVDA_PORT } from "./constants";
import { getGuidepupNVDAInstallationPath } from "./getGuidepupNVDAInstallationPath";
import { Key } from "../Key";
import { Modifiers } from "../Modifiers";
import { NVDAClient } from "./NVDAClient";
import { readKey } from "../../../test/fixtures";

const nvdaDataHandlerStub = jest.fn();
const installationPathDummy = "test-installation-path";

jest.mock("./getGuidepupNVDAInstallationPath", () => ({
  getGuidepupNVDAInstallationPath: jest.fn(),
}));
jest.mock("fs", () => ({
  existsSync: jest.fn(),
  readFileSync: jest.fn(),
}));

describe("NVDAClient", () => {
  let client: NVDAClient;

  beforeEach(() => {
    jest.clearAllMocks();

    jest.mocked(getGuidepupNVDAInstallationPath).mockReturnValue(installationPathDummy);

    jest.mocked(existsSync).mockReturnValue(true);

    jest.mocked(readFileSync).mockImplementation((path, ...args) => {
      if (
        path ===
        join(
          dirname(installationPathDummy),
          "userConfig",
          "remoteAccess",
          "localRelay",
          "NvdaRemoteRelay.pem",
        )
      ) {
        return readKey("server.pem");
      } else if (
        path ===
        join(
          dirname(installationPathDummy),
          "userConfig",
          "addons",
          "remote",
          "globalPlugins",
          "remoteClient",
          "server.pem",
        )
      ) {
        return readKey("server.pem");
      }

      return jest.requireActual("fs").readFileSync(path, ...args);
    });

    client = new NVDAClient();
  });

  it("should get the NVDA installation path so it can find the server CA", async () => {
    try {
      await client.connect();
    } catch {
      // swallow;
    }

    expect(getGuidepupNVDAInstallationPath).toHaveBeenCalled();
  }, 15_000);

  describe("when NVDA is not installed", () => {
    beforeEach(() => {
      jest.mocked(getGuidepupNVDAInstallationPath).mockReturnValue(null);
    });

    it("should reject with a 'not installed' error", async () => {
      await expect(client.connect()).rejects.toThrow(ERR_NVDA_NOT_INSTALLED);
    });
  });

  describe("when NVDA is not running", () => {
    it("should reject with a 'cannot connect' error", async () => {
      await expect(client.connect()).rejects.toThrow(ERR_NVDA_CANNOT_CONNECT);
    }, 15_000);
  });

  describe("when NVDA is running", () => {
    let nvdaServerFake: Server;
    let clientSocket: TLSSocket;

    async function createServerDataPromise(expectedMessages: number) {
      let counter = 0;

      return await new Promise<void>((resolve) =>
        clientSocket.on("data", () => {
          if (++counter === expectedMessages) {
            resolve();
          }
        }),
      );
    }

    beforeEach(async () => {
      const options = {
        key: readKey("server.key"),
        cert: readKey("server.cert"),
        requestCert: false,
      };

      nvdaServerFake = createServer(options, (socket) => {
        clientSocket = socket;
        socket.setEncoding("utf8");
        socket.on("data", nvdaDataHandlerStub);
      });

      await new Promise<void>((resolve) => {
        nvdaServerFake.listen(NVDA_PORT, NVDA_HOST, () => {
          resolve();
        });
      });

      nvdaDataHandlerStub.mockImplementation((data) => {
        const json = JSON.parse(data);

        if (json.type === "join") {
          clientSocket.write(
            JSON.stringify({ type: "channel_joined", user_id: 1 }),
          );
        }
      });

      await client.connect();
    });

    afterEach(() => {
      nvdaServerFake.close();
      client.stop();
      (clientSocket as unknown) = undefined;
    });

    it("should read the CA from the NVDA path", () => {
      expect(readFileSync).toHaveBeenCalledWith(
        join(
          dirname(installationPathDummy),
          "userConfig",
          "remoteAccess",
          "localRelay",
          "NvdaRemoteRelay.pem",
        ),
      );
    });

    it("should send a connection message and a protocol message to NVDA", () => {
      expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
        1,
        JSON.stringify({
          type: "join",
          connection_type: "master",
          channel: "guidepup",
        }) + "\n",
      );
      expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
        2,
        JSON.stringify({
          type: "protocol_version",
          version: 2,
        }) + "\n",
      );
    });

    describe("when NVDA sends a cancel message", () => {
      it("should emit a cancel event", async () => {
        const cancelEmittedPromise = new Promise((resolve) => {
          client.on("cancel", resolve);
        });

        clientSocket.write(JSON.stringify({ type: "cancel" }) + "\n");

        await cancelEmittedPromise;
      });
    });

    describe("when NVDA sends a speak message", () => {
      it("should emit a speak event with a sanitized spoken phrase string", async () => {
        const speakEmittedPromise = new Promise((resolve) => {
          client.on("speak", resolve);
        });

        clientSocket.write(
          JSON.stringify({
            type: "speak",
            sequence: [null, 1, {}, "test", "  test  with   extra spaces  "],
            priority: 1,
          }) + "\n",
        );

        expect(await speakEmittedPromise).toEqual(
          "test, test with extra spaces",
        );
      });
    });

    describe("when sendKeyCode is called with a single key code and no modifiers", () => {
      beforeEach(async () => {
        jest.clearAllMocks();

        const serverDataPromise = createServerDataPromise(2);

        await client.sendKeyCode({
          keyCode: new Key({ keyCode: 1, scanCode: 2, extended: false }),
        });

        await serverDataPromise;
      });

      it("should send a key down and a key up command to NVDA", () => {
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          1,
          JSON.stringify({
            scan_code: 2,
            extended: false,
            vk_code: 1,
            pressed: true,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          2,
          JSON.stringify({
            scan_code: 2,
            extended: false,
            vk_code: 1,
            pressed: false,
            type: "key",
          }) + "\n",
        );
      });
    });

    describe("when sendKeyCode is called with multiple key codes and no modifiers", () => {
      beforeEach(async () => {
        jest.clearAllMocks();

        const serverDataPromise = createServerDataPromise(4);

        await client.sendKeyCode({
          keyCode: [
            new Key({ keyCode: 1, scanCode: 2, extended: false }),
            new Key({ keyCode: 3, scanCode: 4, extended: true }),
          ],
        });

        await serverDataPromise;
      });

      it("should send a key down command for each key, and then a key up command for each key in the reverse order to NVDA", () => {
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          1,
          JSON.stringify({
            scan_code: 2,
            extended: false,
            vk_code: 1,
            pressed: true,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          2,
          JSON.stringify({
            scan_code: 4,
            extended: true,
            vk_code: 3,
            pressed: true,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          3,
          JSON.stringify({
            scan_code: 4,
            extended: true,
            vk_code: 3,
            pressed: false,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          4,
          JSON.stringify({
            scan_code: 2,
            extended: false,
            vk_code: 1,
            pressed: false,
            type: "key",
          }) + "\n",
        );
      });
    });

    describe("when sendKeyCode is called with a key code and modifiers", () => {
      beforeEach(async () => {
        jest.clearAllMocks();

        const serverDataPromise = createServerDataPromise(4);

        await client.sendKeyCode({
          keyCode: new Key({ keyCode: 1, scanCode: 2, extended: false }),
          modifiers: [Modifiers.Alt],
        });

        await serverDataPromise;
      });

      it("should send a key down command for the modifier, then the key, and then a key up command in the reverse order to NVDA", () => {
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          1,
          Modifiers.Alt.toString(true) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          2,
          JSON.stringify({
            scan_code: 2,
            extended: false,
            vk_code: 1,
            pressed: true,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          3,
          JSON.stringify({
            scan_code: 2,
            extended: false,
            vk_code: 1,
            pressed: false,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          4,
          Modifiers.Alt.toString(false) + "\n",
        );
      });
    });

    describe("when sendKeyCode is called with multiple key codes and modifiers", () => {
      beforeEach(async () => {
        jest.clearAllMocks();

        const serverDataPromise = createServerDataPromise(8);

        await client.sendKeyCode({
          keyCode: [
            new Key({ keyCode: 1, scanCode: 2, extended: false }),
            new Key({ keyCode: 3, scanCode: 4, extended: true }),
          ],
          modifiers: [Modifiers.Alt, Modifiers.Control],
        });

        await serverDataPromise;
      });

      it("should send a key down command for the modifier, then the key, and then a key up command in the reverse order to NVDA", () => {
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          1,
          Modifiers.Alt.toString(true) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          2,
          Modifiers.Control.toString(true) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          3,
          JSON.stringify({
            scan_code: 2,
            extended: false,
            vk_code: 1,
            pressed: true,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          4,
          JSON.stringify({
            scan_code: 4,
            extended: true,
            vk_code: 3,
            pressed: true,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          5,
          JSON.stringify({
            scan_code: 4,
            extended: true,
            vk_code: 3,
            pressed: false,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          6,
          JSON.stringify({
            scan_code: 2,
            extended: false,
            vk_code: 1,
            pressed: false,
            type: "key",
          }) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          7,
          Modifiers.Control.toString(false) + "\n",
        );
        expect(nvdaDataHandlerStub).toHaveBeenNthCalledWith(
          8,
          Modifiers.Alt.toString(false) + "\n",
        );
      });
    });

    describe("when stop is called while sendKeyCode calls are in flight", () => {
      let sendKeyCodePromise: Promise<void> | undefined;

      beforeEach(() => {
        jest.clearAllMocks();
      });

      afterEach(async () => {
        await sendKeyCodePromise;
        sendKeyCodePromise = undefined;
      });

      it("should stop gracefully", async () => {
        sendKeyCodePromise = client.sendKeyCode({
          keyCode: [
            new Key({ keyCode: 1, scanCode: 2, extended: false }),
            new Key({ keyCode: 3, scanCode: 4, extended: true }),
            new Key({ keyCode: 5, scanCode: 6, extended: false }),
            new Key({ keyCode: 7, scanCode: 8, extended: true }),
          ],
          modifiers: [Modifiers.Alt, Modifiers.Control],
        });

        expect(() => client.stop()).not.toThrow();
      });
    });

    describe("when captureOptions are passed to connect", () => {
      beforeEach(async () => {
        client.disconnect();

        await client.connect({
          capture: true,
          captureOptions: { initialTimeout: 500 },
        });
      });

      it("should use their initialTimeout for each action", async () => {
        const target = client;
        const capture = await client.enqueueAndTap(async () => {
          setTimeout(() => target.emit("speak", "late phrase"), 800);
        });

        expect(capture.spokenPhrase).toBe("");
      });

      it("should wait longer than the default when theirs is larger", async () => {
        client.disconnect();
        await client.connect({
          capture: true,
          captureOptions: { initialTimeout: 2000 },
        });

        const target = client;
        const capture = await client.enqueueAndTap(async () => {
          setTimeout(() => target.emit("speak", "late phrase"), 1300);
        });

        expect(capture.spokenPhrase).toBe("late phrase");
      }, 15_000);

      it("should let an action's own initialTimeout override them", async () => {
        const target = client;
        const capture = await client.enqueueAndTap(
          async () => {
            setTimeout(() => target.emit("speak", "late phrase"), 800);
          },
          { captureOptions: { initialTimeout: 1500 } },
        );

        expect(capture.spokenPhrase).toBe("late phrase");
      });

      it("should keep them after reconnecting a destroyed socket", async () => {
        let reconnections = 0;
        nvdaServerFake.on("secureConnection", () => reconnections++);

        clientSocket.destroy();
        await new Promise((resolve) => setTimeout(resolve, 200));

        const target = client;
        const capture = await client.enqueueAndTap(async () => {
          setTimeout(() => target.emit("speak", "late phrase"), 800);
        });

        expect(reconnections).toBe(1);
        expect(capture.spokenPhrase).toBe("");
      });

      it("should prefer a command's initialTimeout of 0 over theirs", async () => {
        const target = client;
        const capture = await client.enqueueAndTap(
          async () => {
            setTimeout(() => target.emit("speak", "late phrase"), 300);
          },
          { captureOptions: { initialTimeout: 0 } },
        );

        expect(capture.spokenPhrase).toBe("");
      });
    });
  });

  describe("when an old version of NVDA is running", () => {
    let nvdaServerFake: Server;
    let clientSocket: TLSSocket;

    beforeEach(async () => {
      client?.stop().catch(() => {});

      jest.mocked(existsSync).mockReturnValue(false);

      client = new NVDAClient();

      const options = {
        key: readKey("server.key"),
        cert: readKey("server.cert"),
        requestCert: false,
      };

      nvdaServerFake = createServer(options, (socket) => {
        clientSocket = socket;
        socket.setEncoding("utf8");
        socket.on("data", nvdaDataHandlerStub);
      });

      await new Promise<void>((resolve) => {
        nvdaServerFake.listen(NVDA_PORT, NVDA_HOST, () => {
          resolve();
        });
      });

      nvdaDataHandlerStub.mockImplementation((data) => {
        const json = JSON.parse(data);

        if (json.type === "join") {
          clientSocket.write(
            JSON.stringify({ type: "channel_joined", user_id: 1 }),
          );
        }
      });

      await client.connect();
    });

    afterEach(() => {
      nvdaServerFake.close();
      client.stop();
      (clientSocket as unknown) = undefined;
    });

    it("should read the CA from the legacy NVDA path", () => {
      expect(readFileSync).toHaveBeenCalledWith(
        join(
          dirname(installationPathDummy),
          "userConfig",
          "addons",
          "remote",
          "globalPlugins",
          "remoteClient",
          "server.pem",
        ),
      );
    });
  });

  describe("when an incompatible version of NVDA is running", () => {
    let nvdaServerFake: Server;
    let clientSocket: TLSSocket;

    beforeEach(async () => {
      client?.stop().catch(() => {});

      jest.mocked(existsSync).mockReturnValue(false);
      jest.mocked(readFileSync).mockImplementation((path, ...args) => {
        if (
          path ===
          join(
            dirname(installationPathDummy),
            "userConfig",
            "remoteAccess",
            "localRelay",
            "NvdaRemoteRelay.pem",
          )
        ) {
          throw new Error("test-read-file-error");
        } else if (
          path ===
          join(
            dirname(installationPathDummy),
            "userConfig",
            "addons",
            "remote",
            "globalPlugins",
            "remoteClient",
            "server.pem",
          )
        ) {
          throw new Error("test-read-file-error");
        }

        return jest.requireActual("fs").readFileSync(path, ...args);
      });

      client = new NVDAClient();

      const options = {
        key: readKey("server.key"),
        cert: readKey("server.cert"),
        requestCert: false,
      };

      nvdaServerFake = createServer(options, (socket) => {
        clientSocket = socket;
        socket.setEncoding("utf8");
        socket.on("data", nvdaDataHandlerStub);
      });

      await new Promise<void>((resolve) => {
        nvdaServerFake.listen(NVDA_PORT, NVDA_HOST, () => {
          resolve();
        });
      });

      nvdaDataHandlerStub.mockImplementation((data) => {
        const json = JSON.parse(data);

        if (json.type === "join") {
          clientSocket.write(
            JSON.stringify({ type: "channel_joined", user_id: 1 }),
          );
        }
      });
    });

    afterEach(() => {
      nvdaServerFake?.close();
      client?.stop().catch(() => {});
      (clientSocket as unknown) = undefined;
    });

    it("should reject with a 'not installed' error", async () => {
      await expect(client.connect()).rejects.toThrow(ERR_NVDA_NOT_INSTALLED);
    });
  });

  describe("when no phrases have been spoken", () => {
    it("should return an empty array", async () => {
      expect(await client.spokenPhraseLog()).toEqual([]);
    });
  });

  describe("when multiple actions are enqueued", () => {
    it("should execute actions serially and accumulate spoken phrases", async () => {
      const result1 = Symbol("result-1");
      const result2 = Symbol("result-2");

      const promise1 = client.enqueueAndTap(
        async () => {
          client.emit("speak", "first phrase");

          return result1;
        },
        { capture: true },
      );

      const promise2 = client.enqueueAndTap(
        async () => {
          client.emit("speak", "second phrase");

          return result2;
        },
        { capture: true },
      );

      const [r1, r2] = await Promise.all([promise1, promise2]);

      expect(r1).toEqual({
        itemText: "first phrase",
        result: result1,
        spokenPhrase: "first phrase",
      });
      expect(r2).toEqual({
        itemText: "second phrase",
        result: result2,
        spokenPhrase: "second phrase",
      });

      expect(await client.spokenPhraseLog()).toEqual([
        "first phrase",
        "second phrase",
      ]);
    });

    it("should allow accessing spoken phrase log while actions are in flight", async () => {
      let actionStarted = false;
      let resolveAction!: () => void;

      const action = async () => {
        actionStarted = true;

        await new Promise<void>((resolve) => {
          resolveAction = resolve;
        });

        client.emit("speak", "test phrase");
      };

      client.enqueueAndTap(action, { capture: true });

      await new Promise((resolve) => {
        const checkInterval = setInterval(() => {
          if (actionStarted) {
            clearInterval(checkInterval);
            resolve(undefined);
          }
        }, 10);
      });

      resolveAction();

      const logs = await client.spokenPhraseLog();

      expect(logs).toEqual(["test phrase"]);
    });
  });

  describe("when an enqueued action throws an error", () => {
    it("should reject the action's promise", async () => {
      const testError = new Error("test-action-error");

      const promise = client.enqueueAndTap(
        async () => {
          throw testError;
        },
        { capture: true },
      );

      await expect(promise).rejects.toBe(testError);
    });

    it("should not log the failed action and continue processing subsequent actions", async () => {
      const testError = new Error("test-action-error");
      const successResult = Symbol("success-result");

      const failPromise = client.enqueueAndTap(
        async () => {
          throw testError;
        },
        { capture: true },
      );

      const successPromise = client.enqueueAndTap(
        async () => {
          client.emit("speak", "success phrase");

          return successResult;
        },
        { capture: true },
      );

      await expect(failPromise).rejects.toBe(testError);
      const result = await successPromise;

      expect(result).toEqual({
        itemText: "success phrase",
        result: successResult,
        spokenPhrase: "success phrase",
      });

      expect(await client.spokenPhraseLog()).toEqual(["success phrase"]);
    });

    it("should not log when an action errors and capture is disabled", async () => {
      const testError = new Error("test-action-error");

      const promise = client.enqueueAndTap(
        async () => {
          client.emit("speak", "error phrase");

          throw testError;
        },
        { capture: false },
      );

      await expect(promise).rejects.toBe(testError);

      expect(await client.spokenPhraseLog()).toHaveLength(0);
    });
  });

  describe("when waiting for the first spoken phrase", () => {
    // Bind the client now: a timer that outlives its test must not speak on the
    // next test's client.
    const speakAfter = (ms: number, phrase: string) => {
      const target = client;

      return async () => {
        setTimeout(() => target.emit("speak", phrase), ms);
      };
    };

    it("should capture a phrase within 1000 ms by default", async () => {
      const capture = await client.enqueueAndTap(
        speakAfter(700, "early phrase"),
        { capture: true },
      );

      expect(capture.spokenPhrase).toBe("early phrase");
    });

    it("should not capture a phrase after 1000 ms by default", async () => {
      const capture = await client.enqueueAndTap(
        speakAfter(1300, "late phrase"),
        { capture: true },
      );

      expect(capture.spokenPhrase).toBe("");
    });

    it("should wait for the action's initialTimeout", async () => {
      const capture = await client.enqueueAndTap(
        speakAfter(1300, "late phrase"),
        { capture: true, captureOptions: { initialTimeout: 2000 } },
      );

      expect(capture.spokenPhrase).toBe("late phrase");
    });

    it("should still stop 1000 ms after a phrase once one has been spoken", async () => {
      const target = client;
      const capture = await client.enqueueAndTap(
        async () => {
          setTimeout(() => target.emit("speak", "first phrase"), 300);
          setTimeout(() => target.emit("speak", "second phrase"), 1600);
        },
        { capture: true, captureOptions: { initialTimeout: 5000 } },
      );

      expect(capture.spokenPhrase).toBe("first phrase");
    });

    it("should not apply initialTimeout when a phrase was spoken during the action", async () => {
      let actionDone = 0;

      const capture = await client.enqueueAndTap(
        async () => {
          client.emit("speak", "phrase");
          actionDone = Date.now();
        },
        { capture: true, captureOptions: { initialTimeout: 2500 } },
      );

      expect(capture.spokenPhrase).toBe("phrase");
      expect(Date.now() - actionDone).toBeLessThan(2000);
    }, 15_000);

    it("should wait for the initialTimeout in the default 'initial' capture mode", async () => {
      const capture = await client.enqueueAndTap(
        speakAfter(1300, "late phrase"),
        { capture: "initial", captureOptions: { initialTimeout: 2000 } },
      );

      expect(capture.spokenPhrase).toBe("late phrase");
    }, 15_000);

    it("should return after initialTimeout when nothing is spoken in 'initial' capture mode", async () => {
      const start = Date.now();

      const capture = await client.enqueueAndTap(async () => undefined, {
        capture: "initial",
        captureOptions: { initialTimeout: 1500 },
      });

      expect(capture.spokenPhrase).toBe("");
      expect(Date.now() - start).toBeLessThan(4500);
    }, 15_000);

    it("should not wait when capture is false", async () => {
      const start = Date.now();

      await client.enqueueAndTap(async () => undefined, {
        capture: false,
        captureOptions: { initialTimeout: 5000 },
      });

      expect(Date.now() - start).toBeLessThan(2000);
    }, 15_000);
  });
});
