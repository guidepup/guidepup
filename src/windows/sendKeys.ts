import { ERR_SEND_KEYS } from "./errors";
import type { KeystrokeCommand } from "./KeystrokeCommand";
import { runVbsScript } from "./runVbsScript";

/**
 * The keys are passed to the script as an environment variable rather than
 * being interpolated into the script, so they can never be interpreted as
 * VBScript.
 */
export const SEND_KEYS_VARIABLE = "GUIDEPUP_SEND_KEYS";

const SEND_KEYS_SCRIPT = `set WshShell = CreateObject("WScript.Shell")\nWshShell.SendKeys WshShell.Environment("PROCESS").Item("${SEND_KEYS_VARIABLE}")`;

/**
 * Characters that have special meaning to `WshShell.SendKeys` (modifiers,
 * grouping, and key names), which must be wrapped in braces to be sent as
 * literal characters.
 */
const SEND_KEYS_SPECIAL_CHARACTERS = /[+^%~(){}[\]]/g;

/**
 * Escape literal text so `WshShell.SendKeys` types it verbatim, rather than
 * interpreting characters such as `~` (Enter), `+` (Shift), `^` (Control) or
 * `%` (Alt) as key commands.
 */
function escapeSendKeysCharacters(characters: string): string {
  return characters
    .replace(SEND_KEYS_SPECIAL_CHARACTERS, "{$&}")
    .replace(/\r/g, "")
    .replace(/\n/g, "{ENTER}")
    .replace(/\t/g, "{TAB}");
}

function getKeys(command: KeystrokeCommand): string {
  const characters = escapeSendKeysCharacters(command.characters);

  const modifiers = (command.modifiers ?? [])
    .map((modifier) => modifier.symbol)
    .join("");

  return `${modifiers}${characters}`;
}

export async function sendKeys(command: KeystrokeCommand): Promise<void> {
  const keys = getKeys(command);

  if (!keys) {
    return;
  }

  try {
    await runVbsScript(SEND_KEYS_SCRIPT, { [SEND_KEYS_VARIABLE]: keys });
  } catch (cause) {
    throw new Error(ERR_SEND_KEYS, { cause });
  }
}
