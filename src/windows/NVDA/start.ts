import { type ChildProcess, spawn } from "node:child_process";
import { deleteGuidepupNVDAPid, writeGuidepupNVDAPid } from "./guidepupNVDAPid";
import { ERR_NVDA_CANNOT_BE_STARTED, ERR_NVDA_NOT_INSTALLED } from "../errors";
import { getGuidepupNVDAInstallationPath } from "./getGuidepupNVDAInstallationPath";
import type { NVDARelay } from "./NVDARelay";
import { resolveSessionUserConfigPath } from "./config";
import { waitForRunning } from "./waitForRunning";

const MAX_START_ATTEMPTS = 2;

/**
 * Start Guidepup's NVDA and wait until it has joined the relay.
 */
export async function start(
  relay: Pick<NVDARelay, "isConnected">,
): Promise<void> {
  const executablePath = getGuidepupNVDAInstallationPath();

  if (!executablePath) {
    throw new Error(ERR_NVDA_NOT_INSTALLED);
  }

  const sessionUserConfigPath = resolveSessionUserConfigPath();

  for (let attempt = 0; attempt < MAX_START_ATTEMPTS; attempt++) {
    let nvdaProcess: ChildProcess;

    try {
      nvdaProcess = spawn(
        executablePath,
        ["--config-path", sessionUserConfigPath],
        {
          stdio: "ignore",
        },
      );
    } catch (cause) {
      throw new Error(ERR_NVDA_CANNOT_BE_STARTED, {
        cause,
      });
    }

    // Without a shell, a failed spawn (e.g. ENOENT) is emitted as an "error"
    // event rather than thrown, so treat it as a failed start.
    let onSpawnError!: (error: Error) => void;
    const spawnError = new Promise<never>((_, reject) => {
      onSpawnError = reject;
    });

    nvdaProcess.once("error", onSpawnError);

    writeGuidepupNVDAPid(nvdaProcess.pid);

    try {
      await Promise.race([waitForRunning(relay), spawnError]);

      break;
    } catch (cause) {
      try {
        nvdaProcess.kill("SIGKILL");
      } catch {
        // swallow
      }

      deleteGuidepupNVDAPid();

      if (attempt === MAX_START_ATTEMPTS - 1) {
        throw new Error(ERR_NVDA_CANNOT_BE_STARTED, {
          cause,
        });
      }
    } finally {
      // Keep a no-op listener so a later "error" event cannot crash the host
      // process.
      nvdaProcess.off("error", onSpawnError);
      nvdaProcess.on("error", () => {});
    }
  }
}
