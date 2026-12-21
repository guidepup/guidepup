import { join, sep } from "path";
import { execFile } from "child_process";
import { promises } from "fs";
import { resolveSystem32Path } from "./resolveSystem32Path";
import { tmpdir } from "os";

const { mkdtemp, realpath, rm, writeFile } = promises;

const DEFAULT_MAX_BUFFER = 1000 * 1000 * 100;

const withTempFile = async (fn) =>
  await withTempDir((dir: string) => fn(join(dir, "script.vbs")));

const withTempDir = async (fn) => {
  const dir = await mkdtemp((await realpath(tmpdir())) + sep);

  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true });
  }
};

/**
 * Run a VBScript using the Windows Script Host.
 *
 * Scripts MUST be constant strings. Pass any caller provided values using the
 * `variables` argument, which are exposed to the script as process environment
 * variables (read them with `WshShell.Environment("PROCESS").Item("NAME")`).
 * Never interpolate values into the script text itself.
 *
 * @param {string} script The VBScript to run.
 * @param {object} [variables] Values to expose to the script as process environment variables.
 */
export async function runVbsScript(
  script: string,
  variables: Record<string, string> = {},
): Promise<string> {
  return await withTempFile(async (filePath: string) => {
    await writeFile(filePath, script);

    return new Promise<string | void>((resolve, reject) => {
      const child = execFile(
        resolveSystem32Path("cscript.exe"),
        [filePath],
        {
          env: { ...process.env, ...variables },
          maxBuffer: DEFAULT_MAX_BUFFER,
        },
        (e, stdout) => {
          if (e) {
            return reject(e);
          }

          if (!stdout) {
            return resolve();
          } else {
            return resolve(stdout.trim());
          }
        },
      );

      child.stdin.end();
    });
  });
}
