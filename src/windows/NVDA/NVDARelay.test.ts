import { connect, Server, TLSSocket } from "tls";
import {
  createConnection,
  createServer as createNetServer,
  Server as NetServer,
} from "net";
import {
  ERR_NVDA_CANNOT_CONNECT,
  ERR_NVDA_RELAY_CANNOT_LISTEN,
  ERR_NVDA_RELAY_PORT_IN_USE,
} from "../errors";
import { generateRelayCredentials } from "./generateRelayCredentials";
import { NVDARelay } from "./NVDARelay";

let mockHost = "127.0.0.1";
const mockPort = 46837;

jest.mock("./constants", () => ({
  get NVDA_HOST() {
    return mockHost;
  },
  get NVDA_PORT() {
    return mockPort;
  },
}));

const credentials = generateRelayCredentials();

interface FakeNVDA {
  socket: TLSSocket;
  messages: Record<string, unknown>[];
  closed: Promise<void>;
  nextMessage: () => Promise<Record<string, unknown>>;
}

/**
 * A client that plays NVDA's side of the Remote Access protocol.
 */
async function connectFakeNVDA(): Promise<FakeNVDA> {
  const socket = await new Promise<TLSSocket>((resolve, reject) => {
    const tlsSocket = connect(
      { port: mockPort, host: "127.0.0.1", rejectUnauthorized: false },
      () => resolve(tlsSocket),
    );

    tlsSocket.once("error", reject);
  });

  socket.on("error", () => {});
  socket.setEncoding("utf8");

  const messages: Record<string, unknown>[] = [];
  const waiting: ((message: Record<string, unknown>) => void)[] = [];
  let buffer = "";

  socket.on("data", (data: string) => {
    buffer += data;

    let newlineIndex: number;

    while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
      const message = JSON.parse(buffer.slice(0, newlineIndex));

      buffer = buffer.slice(newlineIndex + 1);
      messages.push(message);
      waiting.shift()?.(message);
    }
  });

  const closed = new Promise<void>((resolve) => socket.once("close", resolve));

  return {
    socket,
    messages,
    closed,
    nextMessage: () =>
      messages.length
        ? Promise.resolve(messages.shift()!)
        : new Promise((resolve) => waiting.push(resolve)),
  };
}

const joinMessage = (channel: string, connectionType = "slave") =>
  JSON.stringify({ type: "join", channel, connection_type: connectionType }) +
  "\n";

describe("NVDARelay", () => {
  let relay: NVDARelay;
  const fakes: FakeNVDA[] = [];

  const fakeNVDA = async () => {
    const fake = await connectFakeNVDA();

    fakes.push(fake);

    return fake;
  };

  beforeEach(() => {
    mockHost = "127.0.0.1";
    relay = new NVDARelay(credentials, { handshakeTimeout: 200 });
  });

  afterEach(() => {
    for (const fake of fakes.splice(0)) {
      fake.socket.destroy();
    }

    relay.close();
  });

  it("should use a random 192-bit key for each relay", () => {
    const other = new NVDARelay(credentials);

    expect(relay.key).toMatch(/^guidepup-[0-9a-f]{48}$/);
    expect(other.key).not.toEqual(relay.key);
  });

  describe("when not listening", () => {
    it("should not be connected", () => {
      expect(relay.isConnected()).toBe(false);
    });

    it("should reject waiting for NVDA", async () => {
      await expect(relay.waitForNVDA(100)).rejects.toThrow(
        ERR_NVDA_CANNOT_CONNECT,
      );
    });

    it("should allow close", () => {
      expect(() => relay.close()).not.toThrow();
    });
  });

  describe("when the port is in use", () => {
    let blocker: NetServer;

    beforeEach(async () => {
      blocker = createNetServer();

      await new Promise<void>((resolve) =>
        blocker.listen(mockPort, "127.0.0.1", resolve),
      );
    });

    afterEach(() => {
      blocker.close();
    });

    it("should reject with a 'port in use' error", async () => {
      await expect(relay.listen()).rejects.toThrow(ERR_NVDA_RELAY_PORT_IN_USE);
    });
  });

  describe("when listening fails for another reason", () => {
    beforeEach(() => {
      mockHost = "guidepup-test-host.invalid";
    });

    it("should reject with a 'cannot listen' error", async () => {
      await expect(relay.listen()).rejects.toThrow(
        ERR_NVDA_RELAY_CANNOT_LISTEN,
      );
    });

    it("should allow listening again when closed during startup", async () => {
      const listening = relay.listen();

      relay.close();

      await expect(listening).rejects.toThrow(ERR_NVDA_RELAY_CANNOT_LISTEN);

      mockHost = "127.0.0.1";

      await expect(relay.listen()).resolves.toBeUndefined();
    });
  });

  describe("when closed before listening", () => {
    let createServerSpy: jest.SpyInstance;

    beforeEach(() => {
      createServerSpy = jest.spyOn(
        jest.requireActual<typeof import("node:tls")>("node:tls"),
        "createServer",
      );
    });

    afterEach(() => {
      createServerSpy.mockRestore();
    });

    it("should close the server once it starts listening", async () => {
      const listening = relay.listen();

      const server: Server = createServerSpy.mock.results[0].value;
      const closed = new Promise<void>((resolve) =>
        server.once("close", resolve),
      );

      relay.close();

      await expect(listening).rejects.toThrow(ERR_NVDA_RELAY_CANNOT_LISTEN);

      await closed;

      expect(server.listening).toBe(false);
    });
  });

  describe("when listening", () => {
    let createServerSpy: jest.SpyInstance;

    beforeEach(async () => {
      // The module object that NVDARelay calls `createServer` on.
      createServerSpy = jest.spyOn(
        jest.requireActual<typeof import("node:tls")>("node:tls"),
        "createServer",
      );

      await relay.listen();
    });

    afterEach(() => {
      createServerSpy.mockRestore();
    });

    it("should listen on the loopback address only", () => {
      const server: Server = createServerSpy.mock.results[0].value;

      expect(server.address()).toEqual({
        address: "127.0.0.1",
        family: "IPv4",
        port: mockPort,
      });
    });

    it("should reject when already listening", async () => {
      await expect(relay.listen()).rejects.toThrow(
        ERR_NVDA_RELAY_CANNOT_LISTEN,
      );
    });

    it("should remain listening when the server emits a later error", () => {
      const server: Server = createServerSpy.mock.results[0].value;

      server.emit("error", new Error("Unexpected server error"));

      expect(server.listening).toBe(true);
    });

    it("should time out waiting for NVDA", async () => {
      await expect(relay.waitForNVDA(50)).rejects.toThrow(
        ERR_NVDA_CANNOT_CONNECT,
      );
    });

    describe("when NVDA joins with the key as the controlled computer", () => {
      let fake: FakeNVDA;
      let socketPromise: Promise<TLSSocket>;

      beforeEach(async () => {
        socketPromise = relay.waitForNVDA(5000);

        fake = await fakeNVDA();

        fake.socket.write(
          "not json\nnull\n" +
            JSON.stringify({ type: "protocol_version", version: 2 }) +
            "\n" +
            joinMessage(relay.key),
        );
      });

      it("should tell NVDA it joined, with Guidepup as the leader", async () => {
        expect(await fake.nextMessage()).toEqual({
          type: "channel_joined",
          channel: relay.key,
          user_ids: [1],
          clients: [{ id: 1, connection_type: "master" }],
        });
      });

      it("should resolve waiting callers with NVDA's socket", async () => {
        const socket = await socketPromise;

        expect(relay.isConnected()).toBe(true);
        expect(await relay.waitForNVDA(100)).toBe(socket);
      });

      it("should hand over a paused socket that carries NVDA's messages", async () => {
        const socket = await socketPromise;

        expect(socket.isPaused()).toBe(true);

        const received = new Promise<string>((resolve) =>
          socket.once("data", resolve),
        );

        socket.resume();
        fake.socket.write('{"type":"speak"}\n');

        expect(await received).toContain('{"type":"speak"}');
      });

      it("should refuse a second NVDA", async () => {
        await socketPromise;

        const second = await fakeNVDA();

        second.socket.write(joinMessage(relay.key));

        await second.closed;

        expect(second.messages).toEqual([]);
      });

      describe("when NVDA disconnects", () => {
        beforeEach(async () => {
          await socketPromise;

          fake.socket.destroy();

          await new Promise((resolve) => setTimeout(resolve, 50));
        });

        it("should no longer be connected", () => {
          expect(relay.isConnected()).toBe(false);
        });

        it("should accept NVDA joining again", async () => {
          const again = await fakeNVDA();

          again.socket.write(joinMessage(relay.key));

          expect((await again.nextMessage()).type).toBe("channel_joined");
          expect(relay.isConnected()).toBe(true);
        });
      });
    });

    describe("when NVDA sends a message in the same write as its join", () => {
      it("should keep the message for the socket's reader", async () => {
        const socketPromise = relay.waitForNVDA(5000);
        const fake = await fakeNVDA();

        fake.socket.write(
          joinMessage(relay.key) + '{"type":"speak","sequence":["early"]}\n',
        );

        const socket = await socketPromise;

        socket.setEncoding("utf8");

        const received = new Promise<string>((resolve) =>
          socket.once("data", resolve),
        );

        socket.resume();

        expect(await received).toContain('"early"');
      });
    });

    describe("when a client joins with the wrong key", () => {
      it("should send an 'incorrect password' error and disconnect it", async () => {
        const fake = await fakeNVDA();

        fake.socket.write(joinMessage("guidepup", "master"));

        await fake.closed;

        expect(fake.messages).toEqual([
          { type: "error", message: "incorrect_password" },
        ]);
        expect(relay.isConnected()).toBe(false);
      });
    });

    describe("when a client joins with the key as a leader", () => {
      it("should disconnect it without joining", async () => {
        const fake = await fakeNVDA();

        fake.socket.write(joinMessage(relay.key, "master"));

        await fake.closed;

        expect(fake.messages).toEqual([]);
        expect(relay.isConnected()).toBe(false);
      });
    });

    describe("when a client never joins", () => {
      it("should disconnect it after the handshake timeout", async () => {
        const fake = await fakeNVDA();

        await fake.closed;

        expect(relay.isConnected()).toBe(false);
      });
    });

    describe("when a client sends too much before joining", () => {
      it("should disconnect it", async () => {
        const fake = await fakeNVDA();

        fake.socket.write("x".repeat(70 * 1024));

        await fake.closed;
      });
    });

    describe("when a client resets its connection", () => {
      it("should not crash", async () => {
        const raw = createConnection(mockPort, "127.0.0.1");

        await new Promise<void>((resolve) => {
          const tlsSocket = connect(
            { socket: raw, rejectUnauthorized: false },
            () => resolve(),
          );

          tlsSocket.on("error", () => {});
        });

        raw.resetAndDestroy();

        await new Promise((resolve) => setTimeout(resolve, 50));

        expect(relay.isConnected()).toBe(false);
      });
    });

    describe("when closed", () => {
      it("should reject waiting callers", async () => {
        const waiting = relay.waitForNVDA(5000);

        relay.close();

        await expect(waiting).rejects.toThrow(ERR_NVDA_CANNOT_CONNECT);
      });

      it("should disconnect NVDA and stop listening", async () => {
        const socketPromise = relay.waitForNVDA(5000);
        const fake = await fakeNVDA();

        fake.socket.write(joinMessage(relay.key));

        await socketPromise;

        relay.close();

        await fake.closed;

        expect(relay.isConnected()).toBe(false);
        await expect(connectFakeNVDA()).rejects.toThrow("ECONNREFUSED");
      });
    });
  });
});
