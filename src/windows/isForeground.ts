import { ERR_FOCUS_NO_IDENTIFIER, ERR_IS_FOREGROUND } from "./errors";
import { runPowerShellScript } from "./runPowerShellScript";
import type { WindowsFocusOptions } from "./focus";

/**
 * The state of a window as reported by `windowsIsForeground`.
 */
export interface WindowsForegroundState {
  /**
   * Whether a window matching the options exists.
   */
  alive: boolean;
  /**
   * Whether that window, or a window it owns such as a dialog, is in front.
   */
  inForeground: boolean;
  /**
   * The current title of the window, empty when it does not exist.
   */
  title: string;
}

const SCRIPT = `
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -MemberDefinition '
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);
' -Name Native -Namespace GuidepupForeground

$title = $env:GUIDEPUP_WINDOW_TITLE
$processId = $env:GUIDEPUP_PROCESS_ID

$window = Get-Process | Where-Object {
  $_.MainWindowHandle -ne 0 -and
  (-not $processId -or $_.Id -eq [int]$processId) -and
  (-not $title -or $_.MainWindowTitle.IndexOf($title, [StringComparison]::OrdinalIgnoreCase) -ge 0)
} | Select-Object -First 1

if (-not $window) {
  '{"alive":false,"inForeground":false,"title":""}'
  exit 0
}

$foreground = [GuidepupForeground.Native]::GetForegroundWindow()
# 3 is GA_ROOTOWNER: a dialog owned by the window counts as the window.
$root = [GuidepupForeground.Native]::GetAncestor($foreground, 3)
$inForeground = ($foreground -eq $window.MainWindowHandle) -or ($root -eq $window.MainWindowHandle)

@{ alive = $true; inForeground = [bool]$inForeground; title = $window.MainWindowTitle } | ConvertTo-Json -Compress
`;

/**
 * [API Reference](https://www.guidepup.dev/docs/api/class-windows-is-foreground)
 *
 * Reports whether the window of a running Windows application is alive and in
 * front. Use it to make sure keys are only sent to the application under test.
 *
 * ```ts
 * import { windowsIsForeground } from "@guidepup/guidepup";
 *
 * (async () => {
 *   const { alive, inForeground } = await windowsIsForeground({
 *     windowTitle: "My App",
 *   });
 * })();
 * ```
 *
 * @param {WindowsFocusOptions} options Identifies the window to check.
 */
export async function isForeground({
  windowTitle,
  processId,
}: WindowsFocusOptions): Promise<WindowsForegroundState> {
  if (!windowTitle && processId === undefined) {
    throw new Error(ERR_FOCUS_NO_IDENTIFIER);
  }

  try {
    const output = await runPowerShellScript(SCRIPT, {
      GUIDEPUP_WINDOW_TITLE: windowTitle ?? "",
      GUIDEPUP_PROCESS_ID: processId === undefined ? "" : String(processId),
    });

    return JSON.parse(output) as WindowsForegroundState;
  } catch (cause) {
    throw new Error(ERR_IS_FOREGROUND, { cause });
  }
}
