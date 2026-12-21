import { execFileSync } from "node:child_process";
import { GUIDEPUP_IDENTIFIER } from "./constants";
import { join } from "node:path";

const PLIST_BUDDY = "/usr/libexec/PlistBuddy";
const SETTING = ":SCRCUserDefaultsAlwaysUsePortableIDs";

/**
 * Whether the entry at `index` is the Guidepup identifier.
 *
 * The indexes come from parsing `Print` output, which is only reliable when
 * every entry is a string. Checking the entry itself before deleting it means
 * a wrong index can never delete one of the user's identifiers.
 */
function isGuidepupEntry(localPlist: string, index: number): boolean {
  try {
    const entry = execFileSync(
      PLIST_BUDDY,
      ["-c", `Print ${SETTING}:${index}`, localPlist],
      {
        encoding: "utf-8",
        stdio: ["ignore", "pipe", "ignore"],
      },
    );

    return entry.trim() === GUIDEPUP_IDENTIFIER;
  } catch {
    return false;
  }
}

/**
 * Remove the Guidepup identifier from the portable preference identifiers
 * that VoiceOver always trusts.
 *
 * While the identifier is trusted VoiceOver uses, without asking, portable
 * preferences carrying it from any volume. The identifier is public, so the
 * trust should only exist while Guidepup has its own preferences mounted.
 *
 * @returns {boolean} Whether the local preferences were changed.
 */
export function untrustPortableIdentifier(
  preferencesDirectory: string,
): boolean {
  const localPlist = join(
    preferencesDirectory,
    "com.apple.VoiceOver4.local.plist",
  );

  let stdout: string;

  try {
    stdout = execFileSync(
      PLIST_BUDDY,
      ["-c", `Print ${SETTING}`, localPlist],
      {
        encoding: "utf-8",
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
  } catch {
    // The setting, or the preferences, don't exist: nothing is trusted.
    return false;
  }

  const identifiers = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && line !== "Array {" && line !== "}");

  let removed = false;

  // Last to first, so that the remaining indexes stay valid.
  for (let index = identifiers.length - 1; index >= 0; index--) {
    if (
      identifiers[index] !== GUIDEPUP_IDENTIFIER ||
      !isGuidepupEntry(localPlist, index)
    ) {
      continue;
    }

    try {
      execFileSync(
        PLIST_BUDDY,
        ["-c", `Delete ${SETTING}:${index}`, localPlist],
        { stdio: "ignore" },
      );

      removed = true;
    } catch {
      // Best effort only.
    }
  }

  return removed;
}
