import { ERR_QUIT } from "./errors";
import { runVbsScript } from "./runVbsScript";

/**
 * The application is passed to the script as an environment variable rather
 * than being interpolated into the script, so it can never be interpreted as
 * VBScript. Double quotes are stripped so it cannot break out of the quoted
 * `taskkill` image name argument either. `taskkill` is run by absolute path
 * (`WshShell.Run` expands `%SystemRoot%`), so a `taskkill.exe` in the working
 * directory is never run.
 */
export const APPLICATION_VARIABLE = "GUIDEPUP_APPLICATION";

const QUIT_SCRIPT = `set WshShell = CreateObject("WScript.Shell")
strApplication = Replace(WshShell.Environment("PROCESS").Item("${APPLICATION_VARIABLE}"), Chr(34), "")
WshShell.Run "%SystemRoot%\\System32\\taskkill.exe /im " & Chr(34) & strApplication & Chr(34),0,False
set WshShell = Nothing`;

/**
 * [API Reference](https://www.guidepup.dev/docs/api/class-windows-quit)
 *
 * Quits a Windows application if running.
 *
 * ```ts
 * import { windowsActivate, windowsQuit } from "@guidepup/guidepup";
 *
 * (async () => {
 *   // Open Microsoft Edge.
 *   await windowsActivate("msedge.exe", "Edge");
 *
 *   // ... perform some commands.
 *
 *   // Quits Microsoft Edge.
 *   await windowsQuit("msedge.exe");
 * })();
 * ```
 *
 * @param {string} application Application executable path identifier.
 */
export async function quit(application: string): Promise<void> {
  try {
    await runVbsScript(QUIT_SCRIPT, { [APPLICATION_VARIABLE]: application });
  } catch (cause) {
    throw new Error(ERR_QUIT, { cause });
  }
}
