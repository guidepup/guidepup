import { ERR_FOCUS, ERR_FOCUS_NO_IDENTIFIER } from "./errors";
import { runPowerShellScript } from "./runPowerShellScript";

/**
 * Identifies the window to focus. At least one property is required. When both
 * are provided the window must match both.
 */
export interface WindowsFocusOptions {
  /**
   * Case insensitive text that the window title must contain.
   */
  windowTitle?: string;
  /**
   * Id of the process that owns the window.
   */
  processId?: number;
}

const SCRIPT = `
$ErrorActionPreference = "Stop"

Add-Type -MemberDefinition '
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
' -Name Native -Namespace Guidepup

$title = $env:GUIDEPUP_WINDOW_TITLE
$processId = $env:GUIDEPUP_PROCESS_ID

$window = Get-Process | Where-Object {
  $_.MainWindowHandle -ne 0 -and
  (-not $processId -or $_.Id -eq [int]$processId) -and
  (-not $title -or $_.MainWindowTitle.IndexOf($title, [StringComparison]::OrdinalIgnoreCase) -ge 0)
} | Select-Object -First 1

if (-not $window) { exit 2 }

if ([Guidepup.Native]::IsIconic($window.MainWindowHandle)) {
  [void][Guidepup.Native]::ShowWindow($window.MainWindowHandle, 9)
}

$shell = New-Object -ComObject WScript.Shell

# Windows can ignore a request to take the foreground, so confirm the window
# really is in front and retry, rather than reporting success blindly.
for ($attempt = 0; $attempt -lt 10; $attempt++) {
  if ($attempt % 2 -eq 0) {
    [void]$shell.AppActivate([int]$window.Id)
  } else {
    [void][Guidepup.Native]::SetForegroundWindow($window.MainWindowHandle)
  }

  Start-Sleep -Milliseconds 150

  if ([Guidepup.Native]::GetForegroundWindow() -eq $window.MainWindowHandle) { exit 0 }
}

exit 3
`;

/**
 * [API Reference](https://www.guidepup.dev/docs/api/class-windows-focus)
 *
 * Focuses the window of an already running Windows application, restoring it
 * if minimised. Unlike `windowsActivate` it never launches anything and makes
 * no assumptions about the application being a browser, so it can be used with
 * any desktop application (Electron, Python, Qt, WPF, ...).
 *
 * ```ts
 * import { windowsFocus } from "@guidepup/guidepup";
 *
 * (async () => {
 *   // Focuses the window whose title contains "Notepad".
 *   await windowsFocus({ windowTitle: "Notepad" });
 * })();
 * ```
 *
 * @param {WindowsFocusOptions} options Identifies the window to focus.
 */
export async function focus({
  windowTitle,
  processId,
}: WindowsFocusOptions): Promise<void> {
  if (!windowTitle && processId === undefined) {
    throw new Error(ERR_FOCUS_NO_IDENTIFIER);
  }

  try {
    await runPowerShellScript(SCRIPT, {
      GUIDEPUP_WINDOW_TITLE: windowTitle ?? "",
      GUIDEPUP_PROCESS_ID: processId === undefined ? "" : String(processId),
    });
  } catch (cause) {
    throw new Error(ERR_FOCUS, { cause });
  }
}
