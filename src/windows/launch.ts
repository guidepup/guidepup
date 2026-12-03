import { type ChildProcess, execFile, spawn } from "child_process";
import { ERR_LAUNCH, ERR_LAUNCH_WINDOW_TIMEOUT, ERR_QUIT } from "./errors";
import { DEFAULT_RUNNING_TIMEOUT } from "../constants";
import { focus } from "./focus";
import { waitForCondition } from "../waitForCondition";

/**
 * Options for launching a desktop application.
 */
export interface WindowsLaunchOptions {
  /**
   * Arguments to pass to the executable.
   */
  args?: string[];
  /**
   * Working directory for the application.
   */
  cwd?: string;
  /**
   * Additional environment variables for the application.
   */
  env?: NodeJS.ProcessEnv;
  /**
   * Case insensitive text that the application window title contains. Strongly
   * recommended: without it the window is matched by the process id of the
   * launched executable, which does not own the window for launchers that hand
   * over to another process.
   */
  windowTitle?: string;
  /**
   * Milliseconds to wait for the window to appear. Defaults to 30 seconds.
   */
  timeout?: number;
}

/**
 * A desktop application launched by `windowsLaunch`.
 */
export interface WindowsApplication {
  /**
   * Id of the launched process.
   */
  processId: number;
  /**
   * Brings the application window to the foreground.
   */
  focus(): Promise<void>;
  /**
   * Quits the application and any processes it started.
   */
  quit(): Promise<void>;
}

/**
 * [API Reference](https://www.guidepup.dev/docs/api/class-windows-launch)
 *
 * Launches a desktop application (Electron, Python, Qt, WPF, ...), waits for
 * its window to appear and focuses it, ready for screen reader automation.
 *
 * ```ts
 * import { nvda, windowsLaunch } from "@guidepup/guidepup";
 *
 * (async () => {
 *   await nvda.start();
 *
 *   const app = await windowsLaunch("python", {
 *     args: ["app.py"],
 *     windowTitle: "My App",
 *   });
 *
 *   await nvda.press("Tab");
 *   console.log(await nvda.lastSpokenPhrase());
 *
 *   await app.quit();
 *   await nvda.stop();
 * })();
 * ```
 *
 * @param {string} executablePath Executable to launch.
 * @param {WindowsLaunchOptions} options Launch options.
 */
export async function launch(
  executablePath: string,
  {
    args = [],
    cwd,
    env,
    windowTitle,
    timeout = DEFAULT_RUNNING_TIMEOUT,
  }: WindowsLaunchOptions = {},
): Promise<WindowsApplication> {
  const child: ChildProcess = spawn(executablePath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: "ignore",
  });

  // Without a shell a failed spawn (e.g. ENOENT) is emitted as an "error"
  // event rather than thrown.
  let spawnError: Error | undefined;

  child.once("error", (cause) => {
    spawnError = new Error(ERR_LAUNCH, { cause });
  });

  const processId = child.pid as number;

  const quit = async (): Promise<void> => {
    try {
      await new Promise<void>((resolve, reject) => {
        execFile(
          "taskkill",
          ["/pid", String(processId), "/t", "/f"],
          (error) => (error ? reject(error) : resolve()),
        );
      });
    } catch (cause) {
      throw new Error(ERR_QUIT, { cause });
    }
  };

  const focusApplication = () =>
    focus(windowTitle ? { windowTitle } : { processId });

  try {
    await waitForCondition(
      async () => {
        // Stop polling as soon as the process failed to start.
        if (spawnError) {
          return true;
        }

        await focusApplication();

        return true;
      },
      {
        pollTimeout: timeout,
        timeoutErrorMessage: ERR_LAUNCH_WINDOW_TIMEOUT,
      },
    );

    if (spawnError) {
      throw spawnError;
    }
  } catch (cause) {
    await quit().catch(() => undefined);

    throw cause;
  }

  return { processId, focus: focusApplication, quit };
}
