import { Applications } from "./Applications";
import type { CommandOptions } from "../CommandOptions";
import { ERR_PREFIX_INVALID_KEY_CODE } from "./errors";
import type { KeyCodeCommand } from "./KeyCodeCommand";
import { retryIfAppleEventTimeout } from "./retryIfAppleEventTimeout";
import { runAppleScript } from "./runAppleScript";
import { withModifiers } from "./withModifiers";

/**
 * Key codes are written into the AppleScript source, so only non-negative
 * integers are allowed. A caller can reach this with any value, for example
 * through `screenReader.perform(command: unknown)` or from plain JavaScript.
 */
const assertKeyCodes = (keyCode: unknown): void => {
  const keyCodes = Array.isArray(keyCode) ? keyCode : [keyCode];

  for (const code of keyCodes) {
    if (!Number.isSafeInteger(code) || (code as number) < 0) {
      throw new Error(`${ERR_PREFIX_INVALID_KEY_CODE}${String(code)}`);
    }
  }
};

export async function keyCode(
  { keyCode, modifiers = [] }: KeyCodeCommand,
  options?: CommandOptions,
): Promise<void> {
  assertKeyCodes(keyCode);

  const keyCodeCommand = `key code ${
    Array.isArray(keyCode) ? `{${keyCode.join(", ")}}` : keyCode
  }`;

  const script = `tell application "${
    Applications.SystemEvents
  }"\n${withModifiers(modifiers, keyCodeCommand)}\nend tell`;

  return await retryIfAppleEventTimeout(
    () => runAppleScript(script, options),
    options,
  );
}
