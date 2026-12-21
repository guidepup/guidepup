import { win32 } from "node:path";

/**
 * Resolve a Windows system executable by absolute path.
 *
 * A bare name such as `cscript` is looked up in the current working directory
 * before `PATH` (unless `NoDefaultCurrentDirectoryInExePath` is set), so an
 * executable with that name planted in the working directory, or earlier on
 * the `PATH`, would run instead.
 *
 * @param {string} executable The file name in System32, for example `cscript.exe`.
 * @returns {string} The absolute path, for example `C:\Windows\System32\cscript.exe`.
 */
export function resolveSystem32Path(executable: string): string {
  return win32.join(
    process.env.SystemRoot || process.env.windir || "C:\\Windows",
    "System32",
    executable,
  );
}
