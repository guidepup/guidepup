import { createServer, type Server, type TLSSocket } from "node:tls";
import {
  ERR_NVDA_CANNOT_CONNECT,
  ERR_NVDA_RELAY_CANNOT_LISTEN,
  ERR_NVDA_RELAY_PORT_IN_USE,
} from "../errors";
import { NVDA_HOST, NVDA_PORT } from "./constants";
import { randomBytes } from "node:crypto";
import type { RelayCredentials } from "./generateRelayCredentials";

/**
 * The id Guidepup uses for itself in the channel. NVDA only uses it to tell
 * leaders apart.
 */
const LEADER_ID = 1;

/**
 * NVDA Remote Access connection types. NVDA still uses the protocol's legacy
 * names on the wire.
 */
const LEADER = "master";
const FOLLOWER = "slave";

const HANDSHAKE_TIMEOUT = 10_000;
const MAX_HANDSHAKE_LENGTH = 64 * 1024;

interface Waiter {
  resolve: (socket: TLSSocket) => void;
  reject: (error: Error) => void;
  timeoutId: NodeJS.Timeout;
}

/**
 * A minimal NVDA Remote Access relay that Guidepup hosts for its own NVDA.
 *
 * NVDA can host the relay itself (`selfHosted`), but then it always listens on
 * every network interface, and anyone who can reach the port and knows the key
 * can control the machine. Instead Guidepup listens on loopback only, with a
 * random key for each session, and NVDA connects to it as a client.
 *
 * Guidepup is both the relay and the only leader: after NVDA joins, NVDA's
 * socket carries the same messages that the relayed connection did.
 */
export class NVDARelay {
  /**
   * The channel key NVDA must join with. Random for each session.
   */
  readonly key = `guidepup-${randomBytes(24).toString("hex")}`;

  #credentials: Pick<RelayCredentials, "cert" | "key">;
  #handshakeTimeout: number;
  #server: Server | null = null;
  #closing = false;
  #sockets = new Set<TLSSocket>();
  #nvdaSocket: TLSSocket | null = null;
  #waiters: Waiter[] = [];

  /**
   * @param {object} credentials The relay certificate and key.
   * @param {object} [options] Additional options.
   * @param {number} [options.handshakeTimeout] How long a connection may take to join, in ms.
   */
  constructor(
    credentials: Pick<RelayCredentials, "cert" | "key">,
    {
      handshakeTimeout = HANDSHAKE_TIMEOUT,
    }: { handshakeTimeout?: number } = {},
  ) {
    this.#credentials = credentials;
    this.#handshakeTimeout = handshakeTimeout;
  }

  /**
   * Listen on loopback. Rejects if the port is in use, so NVDA is never
   * started against a relay that someone else controls.
   */
  async listen(): Promise<void> {
    if (this.#server) {
      throw new Error(ERR_NVDA_RELAY_CANNOT_LISTEN);
    }

    const server = createServer(
      { cert: this.#credentials.cert, key: this.#credentials.key },
      (socket) => this.#handshake(socket),
    );

    this.#server = server;

    let listening = false;

    await new Promise<void>((resolve, reject) => {
      // Stays attached, so a later server error cannot crash the host
      // process. Rejecting after `listen()` has resolved does nothing.
      server.on("error", (cause: NodeJS.ErrnoException) => {
        if (!listening) {
          reject(
            new Error(
              cause.code === "EADDRINUSE"
                ? ERR_NVDA_RELAY_PORT_IN_USE
                : ERR_NVDA_RELAY_CANNOT_LISTEN,
              { cause },
            ),
          );

          if (!this.#closing) {
            this.#finishClose();
          }
        }
      });

      server.once("listening", () => {
        if (this.#closing) {
          reject(new Error(ERR_NVDA_RELAY_CANNOT_LISTEN));

          return;
        }

        listening = true;
        resolve();
      });

      server.once("close", () => this.#finishClose());

      // TLS handshake errors occur before the connection callback.
      // Keep a listener attached so malformed TLS connections cannot
      // generate unhandled server errors.
      server.on("tlsClientError", (_cause, socket) => {
        socket.destroy();
      });

      server.listen(NVDA_PORT, NVDA_HOST);
    });
  }

  /**
   * Whether NVDA has joined and its connection is open.
   */
  isConnected(): boolean {
    return !!this.#nvdaSocket && !this.#nvdaSocket.destroyed;
  }

  /**
   * Resolve with NVDA's socket once NVDA has joined.
   *
   * The socket is paused. The caller attaches its `data` listener and then
   * calls `resume()`, so no message is lost.
   */
  waitForNVDA(timeout: number): Promise<TLSSocket> {
    if (this.isConnected()) {
      return Promise.resolve(this.#nvdaSocket!);
    }

    if (!this.#server || this.#closing) {
      return Promise.reject(new Error(ERR_NVDA_CANNOT_CONNECT));
    }

    return new Promise<TLSSocket>((resolve, reject) => {
      const waiter: Waiter = {
        resolve,
        reject,
        timeoutId: setTimeout(() => {
          this.#waiters = this.#waiters.filter((other) => other !== waiter);

          reject(new Error(ERR_NVDA_CANNOT_CONNECT));
        }, timeout),
      };

      this.#waiters.push(waiter);
    });
  }

  /**
   * Stop listening and close every connection.
   */
  close(): void {
    const waiters = this.#waiters;

    this.#waiters = [];

    for (const { reject, timeoutId } of waiters) {
      clearTimeout(timeoutId);
      reject(new Error(ERR_NVDA_CANNOT_CONNECT));
    }

    for (const socket of this.#sockets) {
      socket.destroy();
    }

    this.#sockets.clear();
    this.#nvdaSocket = null;

    const server = this.#server;

    if (!server || this.#closing) {
      return;
    }

    this.#closing = true;

    if (server.listening) {
      server.close();
    } else {
      // listen() may still be pending. Close the server as soon as it starts
      // listening rather than leaving an untracked server running.
      server.once("listening", () => server.close());
      server.once("error", () => this.#finishClose());
    }
  }

  #finishClose(): void {
    this.#server = null;
    this.#closing = false;
  }

  #handshake(socket: TLSSocket): void {
    this.#sockets.add(socket);

    socket.once("close", () => {
      this.#sockets.delete(socket);

      if (this.#nvdaSocket === socket) {
        this.#nvdaSocket = null;
      }
    });

    // Errors close the socket; keep a listener so they cannot crash the host
    // process. NVDA also opens and drops a connection to read the certificate.
    socket.on("error", () => socket.destroy());

    // Drop connections that never join.
    socket.setTimeout(this.#handshakeTimeout, () => socket.destroy());
    socket.setEncoding("utf8");

    let buffer = "";

    const onData = (data: string) => {
      buffer += data;

      let newlineIndex: number;

      while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newlineIndex);

        buffer = buffer.slice(newlineIndex + 1);

        let message: Record<string, unknown>;

        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }

        // NVDA sends `protocol_version` before `join`; nothing else is
        // accepted before it has joined.
        if (message?.type !== "join") {
          continue;
        }

        socket.off("data", onData);

        this.#join(socket, message, buffer);

        return;
      }

      if (buffer.length > MAX_HANDSHAKE_LENGTH) {
        socket.destroy();
      }
    };

    socket.on("data", onData);
  }

  #join(
    socket: TLSSocket,
    message: Record<string, unknown>,
    remainder: string,
  ): void {
    if (message.channel !== this.key) {
      socket.end(
        JSON.stringify({ type: "error", message: "incorrect_password" }) + "\n",
      );

      return;
    }

    // Only one NVDA, joining as the controlled machine.
    if (
      message.connection_type !== FOLLOWER ||
      this.isConnected() ||
      this.#closing
    ) {
      socket.destroy();

      return;
    }

    socket.setTimeout(0);
    socket.pause();

    if (remainder) {
      socket.unshift(remainder);
    }

    this.#nvdaSocket = socket;

    socket.write(
      JSON.stringify({
        type: "channel_joined",
        channel: this.key,
        user_ids: [LEADER_ID],
        clients: [{ id: LEADER_ID, connection_type: LEADER }],
      }) + "\n",
    );

    const waiters = this.#waiters;

    this.#waiters = [];

    for (const { resolve, timeoutId } of waiters) {
      clearTimeout(timeoutId);
      resolve(socket);
    }
  }
}
