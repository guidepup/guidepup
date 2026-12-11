import { connect, TLSSocket } from "node:tls";
import { dirname, join } from "node:path";
import {
  ERR_NVDA_CANNOT_CONNECT,
  ERR_NVDA_NOT_INSTALLED,
  ERR_NVDA_NOT_RUNNING,
} from "../errors";
import { existsSync, readFileSync } from "node:fs";
import { NVDA_HOST, NVDA_PORT } from "./constants";
import type { Capture } from "../../Capture";
import { CommandOptions } from "../../CommandOptions";
import { DEFAULT_CAPTURE } from "../../constants";
import { delay } from "../../delay";
import { EventEmitter } from "node:events";
import { getGuidepupNVDAInstallationPath } from "./getGuidepupNVDAInstallationPath";
import { KeyCodeCommand } from "../KeyCodeCommand";
import { keyCodeCommands } from "./keyCodeCommands";

const CHANNEL_JOINED = "channel_joined";
const CANCEL = "cancel";
const SPEAK = "speak";

interface NVDABaseMessage extends Record<string, unknown> {
  type: string;
}

interface NVDAChannelJoinedMessage extends NVDABaseMessage {
  type: typeof CHANNEL_JOINED;
  user_id: number;
}

interface NVDACancelMessage extends NVDABaseMessage {
  type: typeof CANCEL;
}

interface NVDASpeakMessage extends NVDABaseMessage {
  type: typeof SPEAK;
  sequence: string[];
  priority: number;
}

const connectionMessage = JSON.stringify({
  type: "join",
  connection_type: "master",
  channel: "guidepup",
});

const protocolMessage = JSON.stringify({
  type: "protocol_version",
  version: 2,
});

const POLL_INTERVAL = 500;
const MAX_CONSECUTIVE_CONNECTION_FAILURES = 20;
const CANCEL_DEBOUNCE_TIMEOUT = 250;
const CANCEL_NOT_FIRE_TIMEOUT = 1000;
const SPEAK_DEBOUNCE_TIMEOUT = 1000;

const isChannelJoinedMessage = (
  message: NVDABaseMessage,
): message is NVDAChannelJoinedMessage => {
  return message.type === CHANNEL_JOINED;
};

const isCancelMessage = (
  message: NVDABaseMessage,
): message is NVDACancelMessage => {
  return message.type === CANCEL;
};

const isSpeakMessage = (
  message: NVDABaseMessage,
): message is NVDASpeakMessage => {
  return message.type === SPEAK;
};

type ActionOptions = Pick<CommandOptions, "capture" | "captureOptions">;

interface QueueAction {
  action: () => Promise<unknown>;
  options: ActionOptions;
  promise: Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

export class NVDAClient extends EventEmitter {
  #inFlight: Promise<unknown> | null = null;
  #queue: QueueAction[] = [];
  #stopped = false;
  #socket: TLSSocket = null;
  #spokenPhrases = [];
  #consecutiveConnectionFailures = 0;
  #capture: CommandOptions["capture"];
  #captureOptions: CommandOptions["captureOptions"];

  /**
   * Get the log of all spoken phrases for this NVDA connection.
   *
   * @returns {Promise<string[]>} All spoken phrases
   */
  async spokenPhraseLog(): Promise<string[]> {
    await this.#waitForAllActions();

    return this.#spokenPhrases;
  }

  /**
   * Clear the log of all spoken phrases for this NVDA connection.
   */
  async clearSpokenPhraseLog(): Promise<void> {
    await this.#waitForAllActions();

    this.#spokenPhrases = [];
  }

  /**
   * Connect to a NVDA instance.
   */
  async connect(options?: ActionOptions): Promise<void> {
    const executablePath = getGuidepupNVDAInstallationPath();

    if (!executablePath) {
      throw new Error(ERR_NVDA_NOT_INSTALLED);
    }

    const caPath = join(
      dirname(executablePath),
      "userConfig",
      "remoteAccess",
      "localRelay",
      "NvdaRemoteRelay.pem",
    );

    const legacyCaPath = join(
      dirname(executablePath),
      "userConfig",
      "addons",
      "remote",
      "globalPlugins",
      "remoteClient",
      "server.pem",
    );

    const caFile = existsSync(caPath) ? caPath : legacyCaPath;

    let ca: Buffer;

    try {
      ca = readFileSync(caFile);
    } catch {
      throw new Error(ERR_NVDA_NOT_INSTALLED);
    }

    return await new Promise<void>((resolve, reject) =>
      this.#connect(
        ca,
        options?.capture,
        options?.captureOptions,
        resolve,
        reject,
      ),
    );
  }

  async #connect(
    ca: Buffer,
    capture: CommandOptions["capture"] = DEFAULT_CAPTURE,
    captureOptions: CommandOptions["captureOptions"],
    onSuccess?: () => void,
    onError?: (error: Error) => void,
  ): Promise<void> {
    let onSuccessCalled = false;

    const onReady = () => {
      this.#consecutiveConnectionFailures = 0;
      this.#capture = capture;
      this.#captureOptions = captureOptions;

      onSuccessCalled = true;
      onSuccess?.();
    };

    this.#socket = connect(
      NVDA_PORT,
      NVDA_HOST,
      {
        ca: [ca],
        checkServerIdentity: () => null,
      },
      async () => {
        this.once(CHANNEL_JOINED, onReady);

        await this.#send(connectionMessage);
        await this.#send(protocolMessage);
      },
    );

    this.#socket.setEncoding("utf8");

    this.#socket.on("error", (cause) => {
      this.off(CHANNEL_JOINED, onReady);
      this.disconnect();

      if (onSuccessCalled) {
        return;
      }

      this.#consecutiveConnectionFailures++;

      if (
        this.#consecutiveConnectionFailures <
        MAX_CONSECUTIVE_CONNECTION_FAILURES
      ) {
        setTimeout(() => {
          this.#connect(ca, capture, captureOptions, onSuccess, onError);
        }, POLL_INTERVAL);

        return;
      }

      onError(new Error(ERR_NVDA_CANNOT_CONNECT, { cause }));
    });

    this.#socket.on("data", (data: string) => {
      if (!data.trim().length) {
        return;
      }

      let parsedData: NVDABaseMessage;

      try {
        parsedData = JSON.parse(data);
      } catch {
        return;
      }

      if (isChannelJoinedMessage(parsedData)) {
        this.emit(CHANNEL_JOINED);

        return;
      }

      if (isCancelMessage(parsedData)) {
        this.emit(CANCEL);

        return;
      }

      if (!isSpeakMessage(parsedData)) {
        return;
      }

      const spokenPhraseParts: string[] = [];

      for (const spokenPhrasePart of parsedData.sequence) {
        if (typeof spokenPhrasePart !== "string") {
          continue;
        }

        spokenPhraseParts.push(
          spokenPhrasePart.trim().replaceAll(/\s\s+/g, " "),
        );
      }

      const spokenPhrase = spokenPhraseParts.join(", ");

      this.emit(SPEAK, spokenPhrase);
    });
  }

  /**
   * Disconnect the NVDA connection.
   */
  disconnect(): void {
    try {
      this.#socket?.destroy();
    } catch {
      // swallow
    }

    this.#socket = null;
    this.#capture = null;
    this.#captureOptions = null;
  }

  /**
   * Stop NVDA action execution.
   */
  async stop(): Promise<void> {
    this.#stopped = true;

    await this.#waitForAllActions();

    this.disconnect();
  }

  /**
   * Send a Key Code command to NVDA.
   *
   * @param {object} keyCommand Key Code command to send to NVDA.
   */
  async sendKeyCode(keyCommand: KeyCodeCommand): Promise<void> {
    const modifiers = keyCommand.modifiers ? keyCommand.modifiers : [];

    const keyCodes = keyCommand.keyCode
      ? Array.isArray(keyCommand.keyCode)
        ? keyCommand.keyCode
        : [keyCommand.keyCode]
      : [];

    const keys = [...modifiers, ...keyCodes];

    for (const key of keys) {
      await this.#send(key.toString(true));
    }

    for (const key of keys.reverse()) {
      await this.#send(key.toString(false));
    }
  }

  /**
   * Stops the current spoken phrase, executes the provided action, and waits
   * for the associated spoken phrase. Actions are executed serially in the
   * order they are enqueued.
   *
   * @param {() => Promise<T>} action Underlying action to capture logs for.
   * @param {object} options Additional options.
   * @returns {Promise<T>} Promise that resolves with the action's result.
   */
  enqueueAndTap<T>(
    action: () => Promise<T>,
    options?: ActionOptions,
  ): Promise<Capture<T>> {
    if (this.#stopped) {
      throw new Error(ERR_NVDA_NOT_RUNNING);
    }

    let resolve, reject;

    const promise = new Promise<Capture<T>>((_resolve, _reject) => {
      resolve = _resolve;
      reject = _reject;
    });

    this.#queue.push({ action, options, promise, resolve, reject });
    this.#processQueue();

    return promise;
  }

  async #waitForAllActions(): Promise<void> {
    const allPromises = this.#queue.map(({ promise }) => promise);

    if (this.#inFlight) {
      allPromises.push(this.#inFlight);
    }

    await Promise.allSettled(allPromises);
  }

  async #processQueue() {
    if (this.#inFlight || this.#queue.length === 0) {
      return;
    }

    const { action, options, resolve, reject, promise } = this.#queue.shift()!;
    this.#inFlight = promise;

    try {
      if (this.#stopped) {
        throw new Error(ERR_NVDA_NOT_RUNNING);
      }

      const spokenPhrases: string[] = [];
      let result: unknown;

      if (options?.capture ?? this.#capture) {
        await this.#stopReading();

        let speakPromiseResolver: () => void;

        const speakPromise = new Promise<void>((resolve) => {
          speakPromiseResolver = resolve;
        });

        let timeoutId: NodeJS.Timeout = null;

        const speakHandler = (spokenPhrase: string) => {
          spokenPhrases.push(spokenPhrase);

          if ((options?.capture ?? this.#capture) === "initial") {
            clearTimeout(timeoutId);
            this.removeListener(SPEAK, speakHandler);
            speakPromiseResolver();
          } else if (timeoutId !== null) {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(timeoutHandler, SPEAK_DEBOUNCE_TIMEOUT);
          }
        };

        const timeoutHandler = () => {
          this.removeListener(SPEAK, speakHandler);
          speakPromiseResolver();
        };

        this.addListener(SPEAK, speakHandler);

        result = await action();

        // Wait longer for the first phrase if none was spoken during the action.
        timeoutId = setTimeout(
          timeoutHandler,
          spokenPhrases.length
            ? SPEAK_DEBOUNCE_TIMEOUT
            : (options?.captureOptions?.initialTimeout ??
                this.#captureOptions?.initialTimeout ??
                SPEAK_DEBOUNCE_TIMEOUT),
        );

        await speakPromise;

        timeoutId = null;
      } else {
        result = await action();
      }

      const spokenPhrase = spokenPhrases.join(". ");

      this.#spokenPhrases.push(spokenPhrase);

      resolve({
        itemText: spokenPhrase ?? "",
        result,
        spokenPhrase: spokenPhrase ?? "",
      });
    } catch (error) {
      reject(error);
    } finally {
      this.#inFlight = null;
      this.#processQueue();
    }
  }

  async #stopReading(): Promise<void> {
    let spoken = true;
    let cancelPromiseResolver = () => null;

    const speakHandler = () => {
      spoken = true;
    };
    const cancelHandler = () => {
      cancelPromiseResolver();
    };

    this.addListener(SPEAK, speakHandler);

    while (spoken) {
      spoken = false;

      const cancelPromise = new Promise<void>((resolve) => {
        cancelPromiseResolver = resolve;
      });

      this.once(CANCEL, cancelHandler);
      this.sendKeyCode(keyCodeCommands.stopSpeech);

      await Promise.race([cancelPromise, delay(CANCEL_NOT_FIRE_TIMEOUT)]);

      cancelPromiseResolver();
      cancelPromiseResolver = () => null;

      await delay(CANCEL_DEBOUNCE_TIMEOUT);
    }

    this.removeListener(CANCEL, cancelHandler);
    this.removeListener(SPEAK, speakHandler);
  }

  async #send(message: string): Promise<void> {
    if (!this.#socket) {
      return;
    }

    if (!message.endsWith("\n")) {
      message += "\n";
    }

    if (this.#socket.destroyed) {
      await this.connect({
        capture: this.#capture,
        captureOptions: this.#captureOptions,
      });
    }

    return new Promise<void>((resolve, reject) => {
      this.#socket.write(message, (err) => {
        if (err) {
          reject(err);

          return;
        }

        resolve();
      });
    });
  }
}
