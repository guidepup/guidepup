import { base } from "../debug";
import type { CommandOptions } from "../CommandOptions";
import { DEFAULT_RETRY_COUNT } from "../constants";
import { ERR_PREFIX_QUIT } from "./errors";
import { escapeAppleScriptString } from "./escapeAppleScriptString";
import { retryIfAppleEventTimeout } from "./retryIfAppleEventTimeout";
import { runAppleScript } from "./runAppleScript";
import { withTransaction } from "./withTransaction";

const debug = base.extend("quit");

/**
 * [API Reference](https://www.guidepup.dev/docs/api/class-macos-quit)
 *
 * Quits a macOS application if running.
 *
 * ```ts
 * import {
 *   macOSActivate,
 *   macOSQuit,
 *   MacOSApplications,
 * } from "@guidepup/guidepup";
 *
 * (async () => {
 *   // Open Safari.
 *   await macOSActivate(MacOSApplications.Safari);
 *
 *   // ... perform some commands.
 *
 *   // Quits Safari.
 *   await macOSQuit(MacOSApplications.Safari);
 * })();
 * ```
 *
 * @param {string} applicationName Application identifier. See [MacOSApplications](https://www.guidepup.dev/docs/api/class-macos-applications).
 * @param {object} options Additional options.
 */
export async function quit(
  applicationName: string,
  options?: CommandOptions,
): Promise<void> {
  debug(applicationName);

  const escapedApplicationName = escapeAppleScriptString(applicationName);

  const script = `tell application "${escapedApplicationName}"\n${withTransaction(
    "quit",
  )}\nend tell`;

  try {
    // Checked in its own script because the quit script can launch a closed
    // application, either when its `tell` block is compiled or when the
    // transaction starts. Only reads state, so like `activate()` it is safe
    // to retry on AppleEvent timeout by default.
    const running = await retryIfAppleEventTimeout(
      () =>
        runAppleScript<string>(
          `return application "${escapedApplicationName}" is running`,
          options,
        ),
      { retries: DEFAULT_RETRY_COUNT, ...options },
    );

    if (running === "false") {
      debug("not running");

      return;
    }

    return await retryIfAppleEventTimeout(
      () => runAppleScript(script, options),
      options,
    );
  } catch (cause) {
    throw new Error(`${ERR_PREFIX_QUIT}${applicationName}`, {
      cause,
    });
  }
}
