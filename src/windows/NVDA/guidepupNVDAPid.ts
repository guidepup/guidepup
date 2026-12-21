import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { DEFAULT_TIMEOUT } from "../../constants";
import { execFile } from "node:child_process";
import { getGuidepupNVDAInstallationPath } from "./getGuidepupNVDAInstallationPath";
import { join } from "node:path";
import { resolveSessionUserConfigPath } from "./config";
import { resolveSystem32Path } from "../resolveSystem32Path";

const getPidFilePath = () =>
  join(resolveSessionUserConfigPath(), "guidepup-nvda.pid");

export function writeGuidepupNVDAPid(pid: number | undefined): void {
  if (!pid) {
    return;
  }

  try {
    const pidFilePath = getPidFilePath();
    const pidString = String(pid);

    writeFileSync(pidFilePath, pidString);
  } catch {
    // Best effort only.
  }
}

export function deleteGuidepupNVDAPid(): void {
  try {
    const pidFilePath = getPidFilePath();

    rmSync(pidFilePath);
  } catch {
    // Best effort only.
  }
}

async function getProcessPath(pid: number): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      resolveSystem32Path("WindowsPowerShell\\v1.0\\powershell.exe"),
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `(Get-Process -Id ${pid} -ErrorAction SilentlyContinue).Path`,
      ],
      { timeout: DEFAULT_TIMEOUT, windowsHide: true },
      (error, stdout) => resolve(error ? "" : String(stdout).trim()),
    );
  });
}

/**
 * Whether an NVDA that Guidepup started is still running, for example after
 * a run that ended without `stop()`.
 *
 * Guidepup's NVDA does not listen on a port, so this checks the recorded
 * process id. The file can be old (it outlives a reboot), and Windows reuses
 * process ids, so the process must also run Guidepup's `nvda.exe`. Otherwise
 * the user's own NVDA could be taken for a leftover, and quit without being
 * started again on stop.
 */
export async function isGuidepupNVDARunning(): Promise<boolean> {
  let pidString: string;

  try {
    const pidFilePath = getPidFilePath();

    pidString = readFileSync(pidFilePath, "utf8").trim();
  } catch {
    return false;
  }

  if (!/^[1-9]\d*$/.test(pidString)) {
    return false;
  }

  const pid = Number(pidString);

  if (!Number.isSafeInteger(pid)) {
    return false;
  }

  try {
    process.kill(pid, 0);
  } catch (cause) {
    if (cause instanceof Error && "code" in cause && cause.code === "EPERM") {
      // The process exists, but we cannot signal it.
    } else {
      return false;
    }
  }

  const guidepupNVDAPath = getGuidepupNVDAInstallationPath();

  if (!guidepupNVDAPath) {
    return false;
  }

  const processPath = await getProcessPath(pid);

  if (!processPath) {
    return false;
  }

  return processPath.toLowerCase() === guidepupNVDAPath.toLowerCase();
}
