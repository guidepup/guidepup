import { base } from "../../../debug";
import { detachPortablePreferences } from "./detachPortablePreferences";
import { getPreferencesDirectory } from "./getPreferencesDirectory";
import { removePortableSymlinks } from "./removePortableSymlinks";
import { resolveCachePath } from "../../../resolveCachePath";
import { resolveDmgPath } from "./resolveDmgPath";
import { restartPreferencesDaemon } from "./restartPreferencesDaemon";
import { untrustPortableIdentifier } from "./untrustPortableIdentifier";

const debug = base.extend("unmountGuidepupPreferences");

/**
 * Undo the changes `mountGuidepupPreferences` made to the user's own
 * VoiceOver preferences, so that nothing keeps trusting or pointing at the
 * Guidepup preferences volume once it is no longer mounted.
 */
function removePortablePreferencesTrust(): void {
  try {
    const preferencesDirectory = getPreferencesDirectory();
    debug("Resolved preferences directory:", preferencesDirectory);

    debug("Removing portable preference symlinks");
    removePortableSymlinks(preferencesDirectory);
    debug("Portable preference symlinks removed");

    debug("Removing trust in portable identifier");

    if (untrustPortableIdentifier(preferencesDirectory)) {
      debug("Portable identifier no longer trusted");

      // The local preferences were edited on disk, so have the preferences
      // daemon drop its cached copy rather than write the identifier back.
      restartPreferencesDaemon();
      debug("Preferences daemon restarted");
    }
  } catch (error) {
    debug("Failed to remove portable preferences trust", error);
    // Best effort only.
  }
}

export function unmountGuidepupPreferences(): void {
  debug("Unmounting Guidepup VoiceOver preferences");

  try {
    const cachePath = resolveCachePath();
    debug("Resolved cache path:", cachePath);

    const dmgPath = resolveDmgPath(cachePath);
    debug("Resolved preferences DMG:", dmgPath);

    debug("Detaching existing preferences DMG");
    detachPortablePreferences(dmgPath);
    debug("Detached existing preferences DMG");
  } finally {
    removePortablePreferencesTrust();
  }
}
