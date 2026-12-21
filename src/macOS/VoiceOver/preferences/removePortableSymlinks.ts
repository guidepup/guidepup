import { lstatSync, readlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { PREFERENCES_PATH } from "./constants";
import { SYMLINK_FILES } from "./createPortableSymlinks";

/**
 * Remove the portable preference symlinks Guidepup created.
 *
 * The symlinks point at a fixed path under `/Volumes`. Left behind after the
 * Guidepup preferences are unmounted they dangle, and VoiceOver would load
 * preferences from any volume that is later mounted at that path.
 *
 * Only symlinks that point at the Guidepup preferences are removed: anything
 * else may be the user's own VoiceOver preferences.
 */
export function removePortableSymlinks(preferencesDirectory: string): void {
  for (const file of SYMLINK_FILES) {
    const linkPath = join(preferencesDirectory, file);

    try {
      if (
        lstatSync(linkPath).isSymbolicLink() &&
        readlinkSync(linkPath) === PREFERENCES_PATH
      ) {
        // Not rmSync with force: on Node 23.11 and 24.0 to 24.13 it skips a
        // symlink whose target is gone, which these always are once the
        // volume is detached (see createPortableSymlinks).
        unlinkSync(linkPath);
      }
    } catch {
      // Doesn't exist, or best effort only.
    }
  }
}
