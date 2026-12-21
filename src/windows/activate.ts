import { basename } from "path";
import { ERR_ACTIVATE } from "./errors";
import { runVbsScript } from "./runVbsScript";

/**
 * Caller provided values are passed to the script (and on to PowerShell, which
 * inherits them) as environment variables rather than being interpolated into
 * the script, so they can never be interpreted as VBScript, WQL or PowerShell.
 * PowerShell is run by absolute path (`WshShell.Run` expands `%SystemRoot%`),
 * so a `powershell.exe` in the working directory is never run.
 */
export const APPLICATION_PATH_VARIABLE = "GUIDEPUP_APPLICATION_PATH";
export const PROCESS_NAME_VARIABLE = "GUIDEPUP_PROCESS_NAME";
export const WINDOW_TITLE_VARIABLE = "GUIDEPUP_WINDOW_TITLE";

// String.raw so that the script below is exactly what the Windows Script Host
// receives. It is a constant: do not interpolate caller provided values.
const ACTIVATE_SCRIPT = String.raw`
SET WshShell = CreateObject("WScript.Shell")
SET ProcessEnv = WshShell.Environment("PROCESS")

strApplicationPath = Replace(ProcessEnv.Item("GUIDEPUP_APPLICATION_PATH"), Chr(34), "")
strWindowTitle = ProcessEnv.Item("GUIDEPUP_WINDOW_TITLE")

IF NOT IsProcessRunning(strApplicationPath) THEN
  WshShell.Run Chr(34) & strApplicationPath & Chr(34) & " -p1 -c"
END IF

WshShell.AppActivate(strWindowTitle)
SET ProcessEnv = Nothing
SET WshShell = Nothing

ShowWindow

Function ShowWindow()
  SET WshShell = CreateObject( "WScript.Shell")

  ShowWindow = WshShell.Run( "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe -NoProfile -ExecutionPolicy Bypass -Command ""Add-Type -MemberDefinition '" & _
    "[DllImport(\""user32.dll\"")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);" & _
    "[DllImport(\""user32.dll\"")] public static extern int SetForegroundWindow(IntPtr hwnd);' -Name PS -Namespace WindowsAPI;" & _
    "$hWnd = (Get-Process $env:GUIDEPUP_PROCESS_NAME).Where({ $_.MainWindowTitle -Match $env:GUIDEPUP_WINDOW_TITLE }, 1).MainWindowHandle;" & _
    "[WindowsAPI.PS]::ShowWindow( $hWnd, 9 );[WindowsAPI.PS]::SetForegroundWindow( $hWnd );""", 0, True ) = 0

  SET WshShell = Nothing
End Function

FUNCTION IsProcessRunning(BYVAL strExecutablePath)
  DIM objWMIService, strWMIQuery

  strWMIQuery = "Select * from Win32_Process where ExecutablePath like '%" & EscapeWqlString(strExecutablePath) & "%'"

  SET objWMIService = GetObject("winmgmts:{impersonationLevel=impersonate}!" & chr(92) & chr(92) & "." & chr(92) & "root" & chr(92) & "cimv2")
  SET colProcesses = objWMIService.ExecQuery(strWMIQuery)

  IF colProcesses.Count > 0 THEN
    IsProcessRunning = TRUE
  ELSE
    IsProcessRunning = FALSE
  END IF

  SET objWMIService = Nothing
END FUNCTION

FUNCTION EscapeWqlString(BYVAL strValue)
  EscapeWqlString = Replace(Replace(strValue, chr(92), chr(92) & chr(92)), "'", chr(92) & "'")
END FUNCTION
`;

/**
 * [API Reference](https://www.guidepup.dev/docs/api/class-windows-activate)
 *
 * Opens a Windows application if not already open, and focuses the application.
 *
 * ```ts
 * import { windowsActivate } from "@guidepup/guidepup";
 *
 * (async () => {
 *   // Opens Microsoft Edge if not already open, and focuses the window.
 *   await windowsActivate("msedge.exe", "Edge");
 * })();
 * ```
 *
 * @param {string} applicationPath Application executable path identifier.
 * @param {string} applicationWindowTitle Application window title identifier.
 */
export async function activate(
  applicationPath: string,
  applicationWindowTitle: string,
): Promise<void> {
  try {
    await runVbsScript(ACTIVATE_SCRIPT, {
      [APPLICATION_PATH_VARIABLE]: applicationPath,
      [PROCESS_NAME_VARIABLE]: basename(applicationPath),
      [WINDOW_TITLE_VARIABLE]: applicationWindowTitle,
    });
  } catch (cause) {
    throw new Error(ERR_ACTIVATE, {
      cause,
    });
  }
}
