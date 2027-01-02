import type { Capture } from "../../Capture";
import { CommandOptions } from "../../CommandOptions";
import { DEFAULT_CAPTURE } from "../../constants";
import { delay } from "../../delay";
import { ERR_NVDA_NOT_RUNNING } from "../errors";
import { EventEmitter } from "node:events";
import { KeyCodeCommand } from "../KeyCodeCommand";
import { keyCodeCommands } from "./keyCodeCommands";
import type { NVDARelay } from "./NVDARelay";
import { resolveInitialTimeout } from "../../resolveInitialTimeout";
import type { TLSSocket } from "node:tls";

const CANCEL = "cancel";
const SPEAK = "speak";

interface NVDABaseMessage extends Record<string, unknown> {
  type: string;
}

interface NVDACancelMessage extends NVDABaseMessage {
  type: typeof CANCEL;
}

interface NVDASpeakMessage extends NVDABaseMessage {
  type: typeof SPEAK;
  sequence: string[];
  priority: number;
}

const CONNECT_TIMEOUT = 10_000;
const CANCEL_DEBOUNCE_TIMEOUT = 250;
const CANCEL_NOT_FIRE_TIMEOUT = 1000;
const SPEAK_DEBOUNCE_TIMEOUT = 1000;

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
  #capture: CommandOptions["capture"];
  #captureOptions: CommandOptions["captureOptions"];
  #relay: Pick<NVDARelay, "waitForNVDA">;

  /**
   * @param {object} relay The relay that Guidepup's NVDA joins.
   */
  constructor(relay: Pick<NVDARelay, "waitForNVDA">) {
    super();

    this.#relay = relay;
  }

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
   * Connect to Guidepup's NVDA. Resolves once NVDA has joined the relay.
   */
  async connect(options?: ActionOptions): Promise<void> {
    const socket = await this.#relay.waitForNVDA(CONNECT_TIMEOUT);

    this.#capture = options?.capture ?? DEFAULT_CAPTURE;
    this.#captureOptions = options?.captureOptions;
    this.#socket = socket;

    socket.setEncoding("utf8");

    socket.on("error", () => {
      if (this.#socket === socket) {
        this.disconnect();
      }
    });

    let buffer = "";

    socket.on("data", (data: string) => {
      buffer += data;

      let newlineIndex: number;

      while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newlineIndex);

        buffer = buffer.slice(newlineIndex + 1);

        this.#handleMessage(line);
      }
    });

    // The relay hands the socket over paused.
    socket.resume();
  }

  #handleMessage(line: string): void {
    if (!line.trim().length) {
      return;
    }

    let parsedData: NVDABaseMessage;

    try {
      parsedData = JSON.parse(line);
    } catch {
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

      spokenPhraseParts.push(spokenPhrasePart.trim().replaceAll(/\s\s+/g, " "));
    }

    const spokenPhrase = spokenPhraseParts.join(", ");

    this.emit(SPEAK, spokenPhrase);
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

      const initialTimeout = resolveInitialTimeout(
        options?.captureOptions,
        this.#captureOptions,
      );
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
            : (initialTimeout ?? SPEAK_DEBOUNCE_TIMEOUT),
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
