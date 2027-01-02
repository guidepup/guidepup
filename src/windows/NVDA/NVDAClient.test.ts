import { connect, createServer, Server, TLSSocket } from "tls";
import { AddressInfo } from "net";
import { ERR_NVDA_CANNOT_CONNECT } from "../errors";
import { Key } from "../Key";
import { Modifiers } from "../Modifiers";
import { NVDAClient } from "./NVDAClient";
import { readKey } from "../../../test/fixtures";

const nvdaDataHandlerStub = jest.fn();

interface SocketPair {
  server: Server;
  /**
   * Plays Guidepup's NVDA.
   */
  nvdaSocket: TLSSocket;
  /**
   * The socket the relay hands to the client: paused, as the relay does.
   */
  relaySocket: TLSSocket;
}

/**
 * A connected TLS socket pair on an ephemeral loopback port, standing in for
 * NVDA's connection to the relay after it has joined.
 */
async function createSocketPair(): Promise<SocketPair> {
  let resolveNvdaSocket: (socket: TLSSocket) => void;

  const nvdaSocketPromise = new Promise<TLSSocket>((resolve) => {
    resolveNvdaSocket = resolve;
  });

  const server = createServer(
    {
      key: readKey("server.key"),
      cert: readKey("server.cert"),
    },
    (socket) => {
      socket.setEncoding("utf8");
      socket.on("data", nvdaDataHandlerStub);
      socket.on("error", () => {});
      resolveNvdaSocket(socket);
    },
  );

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const relaySocket = await new Promise<TLSSocket>((resolve) => {
    const socket = connect(
      {
        port: (server.address() as AddressInfo).port,
        host: "127.0.0.1",
        rejectUnauthorized: false,
      },
      () => resolve(socket),
    );
  });

  relaySocket.pause();

  return { server, nvdaSocket: await nvdaSocketPromise, relaySocket };
}

const closeSocketPair = ({ server, nvdaSocket, relaySocket }: SocketPair) => {
  relaySocket.destroy();
  nvdaSocket.destroy();
  server.close();
};

describe("NVDAClient", () => {
  const relayStub = { waitForNVDA: jest.fn() };
  let client: NVDAClient;

  beforeEach(() => {
    jest.clearAllMocks();

    client = new NVDAClient(relayStub);
  });

  describe("when NVDA does not join the relay", () => {
    beforeEach(() => {
      relayStub.waitForNVDA.mockRejectedValue(
        new Error(ERR_NVDA_CANNOT_CONNECT),
      );
    });

    it("should reject with a 'cannot connect' error", async () => {
      await expect(client.connect()).rejects.toThrow(ERR_NVDA_CANNOT_CONNECT);
    });

    it("should wait up to 10 seconds for NVDA", async () => {
      await client.connect().catch(() => {});

      expect(relayStub.waitForNVDA).toHaveBeenCalledWith(10_000);
    });
  });

  describe("when NVDA has joined the relay", () => {
    let pair: SocketPair;

    async function createServerDataPromise(expectedMessages: number) {
      let counter = 0;

      return await new Promise<void>((resolve) =>
        pair.nvdaSocket.on("data", () => {
          if (++counter === expectedMessages) {
            resolve();
          }
        }),
      );
    }

    const nextEvent = (event: string) =>
      new Promise((resolve) => client.once(event, resolve));

    beforeEach(async () => {
      pair = await createSocketPair();

      relayStub.waitForNVDA.mockResolvedValue(pair.relaySocket);

      await client.connect();
    });

    afterEach(async () => {
      await client.stop();
      closeSocketPair(pair);
    });

    it("should not send a join message, because the relay has handled it", async () => {
      const serverDataPromise = createServerDataPromise(2);

      await client.sendKeyCode({
        keyCode: new Key({ keyCode: 1, scanCode: 2, extended: false }),
      });

      await serverDataPromise;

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
    });

    describe("when NVDA sends a cancel message", () => {
      it("should emit a cancel event", async () => {
        const cancelEmittedPromise = nextEvent("cancel");

        pair.nvdaSocket.write(JSON.stringify({ type: "cancel" }) + "\n");

        await cancelEmittedPromise;
      });
    });

    describe("when NVDA sends a speak message", () => {
      it("should emit a speak event with a sanitized spoken phrase string", async () => {
        const speakEmittedPromise = nextEvent("speak");

        pair.nvdaSocket.write(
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

    describe("when NVDA sends two messages in one write", () => {
      it("should emit an event for each message", async () => {
        const phrases: string[] = [];
        const secondPhrase = new Promise<void>((resolve) => {
          client.on("speak", (phrase: string) => {
            phrases.push(phrase);

            if (phrases.length === 2) {
              resolve();
            }
          });
        });

        pair.nvdaSocket.write(
          JSON.stringify({ type: "speak", sequence: ["one"] }) +
            "\n" +
            JSON.stringify({ type: "speak", sequence: ["two"] }) +
            "\n",
        );

        await secondPhrase;

        expect(phrases).toEqual(["one", "two"]);
      });
    });

    describe("when NVDA sends one message in two writes", () => {
      it("should emit one event for the whole message", async () => {
        const speakEmittedPromise = nextEvent("speak");
        const message = JSON.stringify({ type: "speak", sequence: ["split"] });

        pair.nvdaSocket.write(message.slice(0, 10));
        await new Promise((resolve) => setTimeout(resolve, 50));
        pair.nvdaSocket.write(message.slice(10) + "\n");

        expect(await speakEmittedPromise).toEqual("split");
      });
    });

    describe("when NVDA sends lines that are not speech", () => {
      it("should ignore empty lines, invalid JSON and other message types", async () => {
        const speakHandler = jest.fn();

        client.on("speak", speakHandler);

        const speakEmittedPromise = nextEvent("speak");

        pair.nvdaSocket.write(
          "\n  \nnot json\n" +
            JSON.stringify({ type: "tone", hz: 440 }) +
            "\n" +
            JSON.stringify({ type: "speak", sequence: ["after"] }) +
            "\n",
        );

        expect(await speakEmittedPromise).toEqual("after");
        expect(speakHandler).toHaveBeenCalledTimes(1);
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
      async function reconnect(initialTimeout: number) {
        client.disconnect();
        closeSocketPair(pair);

        pair = await createSocketPair();

        relayStub.waitForNVDA.mockResolvedValue(pair.relaySocket);

        await client.connect({
          capture: true,
          captureOptions: { initialTimeout },
        });
      }

      beforeEach(async () => {
        await reconnect(500);
      });

      it("should use their initialTimeout for each action", async () => {
        const capture = await client.enqueueAndTap(async () => {
          setTimeout(() => client.emit("speak", "late phrase"), 800);
        });

        expect(capture.spokenPhrase).toBe("");
      });

      it("should wait longer than the default when theirs is larger", async () => {
        await reconnect(2000);

        const capture = await client.enqueueAndTap(async () => {
          setTimeout(() => client.emit("speak", "late phrase"), 1300);
        });

        expect(capture.spokenPhrase).toBe("late phrase");
      }, 15_000);

      it("should let an action's own initialTimeout override them", async () => {
        const capture = await client.enqueueAndTap(
          async () => {
            setTimeout(() => client.emit("speak", "late phrase"), 800);
          },
          { captureOptions: { initialTimeout: 1500 } },
        );

        expect(capture.spokenPhrase).toBe("late phrase");
      });

      it("should keep them after reconnecting a destroyed socket", async () => {
        const secondPair = await createSocketPair();

        try {
          relayStub.waitForNVDA.mockResolvedValue(secondPair.relaySocket);

          pair.relaySocket.destroy();

          const capture = await client.enqueueAndTap(async () => {
            setTimeout(() => client.emit("speak", "late phrase"), 800);
          });

          expect(relayStub.waitForNVDA).toHaveBeenCalledWith(10_000);
          expect(capture.spokenPhrase).toBe("");
        } finally {
          closeSocketPair(secondPair);
        }
      });

      it("should prefer a command's initialTimeout of 0 over theirs", async () => {
        const capture = await client.enqueueAndTap(
          async () => {
            setTimeout(() => client.emit("speak", "late phrase"), 300);
          },
          { captureOptions: { initialTimeout: 0 } },
        );

        expect(capture.spokenPhrase).toBe("");
      });
    });

    describe("when the connection to NVDA fails", () => {
      it("should drop the connection and send nothing", async () => {
        pair.relaySocket.emit("error", new Error("test-error"));

        jest.clearAllMocks();

        await client.sendKeyCode({
          keyCode: new Key({ keyCode: 1, scanCode: 2, extended: false }),
        });

        expect(pair.relaySocket.destroyed).toBe(true);
        expect(relayStub.waitForNVDA).not.toHaveBeenCalled();
      });
    });

    describe("when NVDA closes the connection and joins the relay again", () => {
      let secondPair: SocketPair;

      beforeEach(async () => {
        secondPair = await createSocketPair();

        relayStub.waitForNVDA.mockResolvedValue(secondPair.relaySocket);

        pair.relaySocket.destroy();

        jest.clearAllMocks();
      });

      afterEach(() => {
        closeSocketPair(secondPair);
      });

      it("should wait for NVDA again and send on the new connection", async () => {
        const received = new Promise<string>((resolve) =>
          secondPair.nvdaSocket.once("data", resolve),
        );

        await client.sendKeyCode({
          keyCode: new Key({ keyCode: 1, scanCode: 2, extended: false }),
        });

        expect(relayStub.waitForNVDA).toHaveBeenCalledWith(10_000);
        expect(JSON.parse((await received).split("\n")[0])).toMatchObject({
          type: "key",
          pressed: true,
        });
      });

      it("should ignore a late error on the old connection", async () => {
        await client.sendKeyCode({
          keyCode: new Key({ keyCode: 1, scanCode: 2, extended: false }),
        });

        pair.relaySocket.emit("error", new Error("test-late-error"));

        expect(secondPair.relaySocket.destroyed).toBe(false);
      });
    });
  });

  describe("when NVDA speaks before the client attaches", () => {
    let pair: SocketPair;

    beforeEach(async () => {
      pair = await createSocketPair();

      relayStub.waitForNVDA.mockResolvedValue(pair.relaySocket);
    });

    afterEach(async () => {
      await client.stop();
      closeSocketPair(pair);
    });

    it("should still emit the message, because the relay hands the socket over paused", async () => {
      pair.nvdaSocket.write(
        JSON.stringify({ type: "speak", sequence: ["early"] }) + "\n",
      );

      await new Promise((resolve) => setTimeout(resolve, 50));

      const speakEmittedPromise = new Promise((resolve) =>
        client.once("speak", resolve),
      );

      await client.connect();

      expect(await speakEmittedPromise).toEqual("early");
    });
  });

  describe("when no phrases have been spoken", () => {
    it("should return an empty array", async () => {
      expect(await client.spokenPhraseLog()).toEqual([]);
    });
  });

  describe("when multiple actions are enqueued", () => {
    it("should execute actions serially and accumulate spoken phrases", async () => {
      jest.spyOn(client, "sendKeyCode").mockImplementation(async () => {
        client.emit("cancel");
      });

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
    it("should reject an invalid initialTimeout before interrupting speech", async () => {
      const action = jest.fn();
      const sendKeyCode = jest.spyOn(client, "sendKeyCode");

      await expect(
        client.enqueueAndTap(action, {
          capture: true,
          captureOptions: { initialTimeout: NaN },
        }),
      ).rejects.toThrow(RangeError);
      expect(action).not.toHaveBeenCalled();
      expect(sendKeyCode).not.toHaveBeenCalled();
    });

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
