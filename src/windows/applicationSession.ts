import {
  ERR_SESSION_FOCUS_LOST,
  ERR_SESSION_KEY_BLOCKED,
  ERR_SESSION_KEY_INVALID,
  ERR_SESSION_WINDOW_CLOSED,
} from "./errors";
import { focus, type WindowsFocusOptions } from "./focus";
import { isForeground } from "./isForeground";
import type { NVDA } from "./NVDA/NVDA";
import { waitForSpeechToSettle } from "./waitForSpeechToSettle";
import type { WaitForSpeechToSettleOptions } from "./waitForSpeechToSettle";

type SessionScreenReader = Pick<
  NVDA,
  "press" | "perform" | "spokenPhraseLog" | "clearSpokenPhraseLog"
>;

/**
 * Options for `windowsApplicationSession`.
 */
export interface WindowsApplicationSessionOptions extends WindowsFocusOptions {
  /**
   * How long to wait for speech to settle after each step.
   */
  settle?: WaitForSpeechToSettleOptions;
}

/**
 * What the screen reader said for one step.
 */
export interface WindowsApplicationStep {
  /**
   * 1 based position of the step.
   */
  step: number;
  /**
   * Everything spoken for the step, joined with " | ". Empty when nothing was
   * spoken.
   */
  phrase: string;
  /**
   * The individual phrases that were spoken.
   */
  phrases: string[];
}

/**
 * Options for `walk`.
 */
export interface WindowsApplicationWalkOptions {
  /**
   * Most steps to take. Defaults to 100.
   */
  maximum?: number;
  /**
   * Stop after the same phrase was spoken this many times in a row after the
   * first time. Defaults to 2, so legitimate repeats such as several identical
   * links in a row do not end the walk early.
   */
  repeats?: number;
}

/**
 * The outcome of `walk`.
 */
export interface WindowsApplicationWalk {
  steps: WindowsApplicationStep[];
  /**
   * Why the walk ended: the same phrase `"repeated"`, a full lap of two or more
   * phrases came round again (`"cycle"`, as Tab does when focus wraps), or the
   * `"maximum"` number of steps was reached (so there may be more).
   */
  stoppedBy: "repeated" | "cycle" | "maximum";
  /**
   * How many stops make up one lap. Only set when `stoppedBy` is `"cycle"`.
   */
  cycleLength?: number;
}

/**
 * A screen reader session bound to one desktop application window.
 */
export interface WindowsApplicationSession {
  /**
   * What the screen reader said when the window was focused.
   */
  initialPhrases: string[];
  /**
   * Brings the window back to the front and returns what was announced.
   */
  refocus(): Promise<string[]>;
  /**
   * Presses a key, such as "Tab", "Shift+Tab", "ArrowDown" or "Escape", once
   * or `count` times, returning what was spoken for each press.
   */
  press(
    key: string,
    options?: { count?: number },
  ): Promise<WindowsApplicationStep[]>;
  /**
   * Performs a screen reader command, such as
   * `nvda.keyboardCommands.reportTitle`, returning what was spoken.
   */
  perform(
    command: Parameters<SessionScreenReader["perform"]>[0],
  ): Promise<WindowsApplicationStep>;
  /**
   * Presses a key until the same phrase repeats (the end of a list or the
   * application) or `maximum` steps were taken.
   */
  walk(
    key: string,
    options?: WindowsApplicationWalkOptions,
  ): Promise<WindowsApplicationWalk>;
  /**
   * Returns what was spoken since the last step, without pressing anything.
   */
  read(): Promise<string[]>;
}

const KEY_ALIASES: Record<string, string> = {
  down: "ArrowDown",
  arrowdown: "ArrowDown",
  up: "ArrowUp",
  arrowup: "ArrowUp",
  left: "ArrowLeft",
  arrowleft: "ArrowLeft",
  right: "ArrowRight",
  arrowright: "ArrowRight",
  enter: "Enter",
  return: "Enter",
  space: "Space",
  esc: "Escape",
  escape: "Escape",
  tab: "Tab",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
};

const MODIFIER_ALIASES: Record<string, string> = {
  ctrl: "Control",
  control: "Control",
  alt: "Alt",
  shift: "Shift",
};

const BLOCKED_MODIFIERS = new Set(["win", "windows", "meta", "super", "cmd"]);

const sorted = (modifiers: string[]) => [...modifiers].sort().join("+");

const isBlockedSystemShortcut = (modifiers: string[], base: string) => {
  const combination = sorted(modifiers);

  return (
    (combination === "Alt" && ["f4", "tab", "escape", "esc"].includes(base)) ||
    (combination === "Alt+Control" && ["delete", "del"].includes(base)) ||
    ((combination === "Control" || combination === "Control+Shift") &&
      ["escape", "esc"].includes(base))
  );
};

/**
 * Returns the length of the lap that just completed, or 0 when the last
 * phrases are not a lap repeated. A lap needs at least two stops: a single
 * phrase repeating is handled separately, and is not always the end.
 */
function findCompletedLap(phrases: string[]): number {
  for (let length = 2; length * 2 <= phrases.length; length++) {
    const latest = phrases.slice(-length).join("\n");
    const before = phrases.slice(-length * 2, -length).join("\n");

    if (latest === before) {
      return length;
    }
  }

  return 0;
}

/**
 * Validates a key and returns it in the form `press` understands. Windows key
 * combinations and shortcuts that would leave the application under test
 * (Alt+F4, Alt+Tab, Ctrl+Alt+Delete, ...) are refused.
 */
export function resolveSessionKey(key: string): string {
  const trimmed = typeof key === "string" ? key.trim() : "";

  if (!trimmed || trimmed.length > 40) {
    throw new Error(ERR_SESSION_KEY_INVALID);
  }

  const parts = trimmed
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    throw new Error(ERR_SESSION_KEY_INVALID);
  }

  const base = parts[parts.length - 1].toLowerCase();
  const modifiers = parts.slice(0, -1).map((part) => part.toLowerCase());

  if (modifiers.some((modifier) => BLOCKED_MODIFIERS.has(modifier))) {
    throw new Error(`${ERR_SESSION_KEY_BLOCKED}: ${trimmed}`);
  }

  const resolvedModifiers = modifiers.map(
    (modifier) => MODIFIER_ALIASES[modifier] ?? modifier,
  );

  if (isBlockedSystemShortcut(resolvedModifiers, base)) {
    throw new Error(`${ERR_SESSION_KEY_BLOCKED}: ${trimmed}`);
  }

  const resolvedBase = KEY_ALIASES[base] ?? parts[parts.length - 1];

  return [...resolvedModifiers, resolvedBase].join("+");
}

/**
 * [API Reference](https://www.guidepup.dev/docs/api/class-windows-application-session)
 *
 * Starts a screen reader session on one desktop application window. It focuses
 * the window, then guards every step: before and after each key it confirms the
 * window is still alive and in front, and stops instead of sending keys to
 * another application. After each step it waits for speech to settle and
 * returns exactly what was spoken for it.
 *
 * The screen reader must have been started with `capture: true`.
 *
 * ```ts
 * import {
 *   nvda,
 *   windowsApplicationSession,
 *   windowsLaunch,
 * } from "@guidepup/guidepup";
 *
 * (async () => {
 *   await nvda.start({ capture: true });
 *
 *   const app = await windowsLaunch("my-app.exe", { windowTitle: "My App" });
 *   const session = await windowsApplicationSession(nvda, {
 *     windowTitle: "My App",
 *   });
 *
 *   const { steps } = await session.walk("Tab");
 *
 *   console.log(steps.map(({ phrase }) => phrase));
 *
 *   await app.quit();
 *   await nvda.stop();
 * })();
 * ```
 *
 * @param {NVDA} screenReader A started screen reader.
 * @param {WindowsApplicationSessionOptions} options Identifies the window.
 */
export async function windowsApplicationSession(
  screenReader: SessionScreenReader,
  { settle, ...target }: WindowsApplicationSessionOptions,
): Promise<WindowsApplicationSession> {
  const collect = async (): Promise<string[]> => {
    await waitForSpeechToSettle(screenReader, settle);

    const phrases = (await screenReader.spokenPhraseLog()).filter(Boolean);

    await screenReader.clearSpokenPhraseLog();

    return phrases;
  };

  const toStep = (step: number, phrases: string[]): WindowsApplicationStep => ({
    step,
    phrase: phrases.join(" | "),
    phrases,
  });

  const requireForeground = async (): Promise<void> => {
    const { alive, inForeground, title } = await isForeground(target);

    if (!alive) {
      throw new Error(ERR_SESSION_WINDOW_CLOSED);
    }

    if (!inForeground) {
      throw new Error(`${ERR_SESSION_FOCUS_LOST}: "${title}"`);
    }
  };

  const guarded = async (send: () => Promise<unknown>): Promise<string[]> => {
    await requireForeground();
    await send();

    const phrases = await collect();

    await requireForeground();

    return phrases;
  };

  const refocus = async (): Promise<string[]> => {
    await screenReader.clearSpokenPhraseLog();
    await focus(target);

    return await collect();
  };

  const initialPhrases = await refocus();

  const press = async (key: string, { count = 1 } = {}) => {
    const resolved = resolveSessionKey(key);
    const steps: WindowsApplicationStep[] = [];

    for (let step = 1; step <= count; step++) {
      steps.push(
        toStep(
          step,
          await guarded(() => screenReader.press(resolved)),
        ),
      );
    }

    return steps;
  };

  return {
    initialPhrases,
    refocus,
    press,
    async perform(command) {
      return toStep(
        1,
        await guarded(() => screenReader.perform(command)),
      );
    },
    async walk(key, { maximum = 100, repeats = 2 } = {}) {
      const resolved = resolveSessionKey(key);
      const steps: WindowsApplicationStep[] = [];

      let previous: string | null = null;
      let repeated = 0;

      for (let step = 1; step <= maximum; step++) {
        const phrases = await guarded(() => screenReader.press(resolved));
        const taken = toStep(step, phrases);

        steps.push(taken);

        repeated = taken.phrase === previous ? repeated + 1 : 0;
        previous = taken.phrase;

        if (repeated >= repeats) {
          return { steps, stoppedBy: "repeated" };
        }

        const cycleLength = findCompletedLap(steps.map(({ phrase }) => phrase));

        if (cycleLength > 0) {
          return { steps, stoppedBy: "cycle", cycleLength };
        }
      }

      return { steps, stoppedBy: "maximum" };
    },
    async read() {
      return await collect();
    },
  };
}
