import { DEFAULT_MAX_BUFFER } from "../constants";
import { execFile } from "child_process";

const POWERSHELL = "powershell";

/**
 * Runs a PowerShell script, passing values through environment variables
 * rather than interpolating them into the script so that arbitrary window
 * titles and paths can never be interpreted as code.
 */
export async function runPowerShellScript(
  script: string,
  env: Record<string, string> = {},
): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const child = execFile(
      POWERSHELL,
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-EncodedCommand",
        Buffer.from(script, "utf16le").toString("base64"),
      ],
      {
        env: { ...process.env, ...env },
        maxBuffer: DEFAULT_MAX_BUFFER,
        windowsHide: true,
      },
      (error, stdout) => {
        if (error) {
          return reject(error);
        }

        return resolve(stdout.trim());
      },
    );

    child.stdin?.end();
  });
}
