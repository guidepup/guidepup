export const ERR_NVDA_NOT_INSTALLED =
  "NVDA is not installed\n\nPlease ensure you have run:\n\n\t- `npx @guidepup/setup setup` at least once on your machine to configure the OS\n\t- `npx @guidepup/setup install` at least once for this project to install screen reader assets";
export const ERR_NVDA_FAILED_TO_CREATE_GUIDEPUP_PREFERENCES =
  "Failed to create Guidepup preferences\n\nPlease ensure you have run:\n\n\t- `npx @guidepup/setup setup` at least once on your machine to configure the OS\n\t- `npx @guidepup/setup install` at least once for this project to install screen reader assets";
export const ERR_NVDA_NOT_SUPPORTED = "NVDA is not supported";
export const ERR_NVDA_ALREADY_RUNNING = "NVDA is already running";
export const ERR_NVDA_NOT_RUNNING = "NVDA is not running";
export const ERR_NVDA_CANNOT_BE_STARTED = "NVDA cannot be started";
export const ERR_NVDA_CANNOT_CONNECT = "Cannot connect to NVDA";
export const ERR_NVDA_QUIT = "NVDA cannot be quit";
export const ERR_NVDA_QUIT_TIMEOUT =
  "Timed out waiting for NVDA to quit (an NVDA dialog may be open)";
export const ERR_NVDA_RUNNING_TIMEOUT =
  "Timed out waiting for NVDA to be running";

export const ERR_ACTIVATE = "Unable to activate application";
export const ERR_QUIT = "Unable to quit application";
export const ERR_SEND_KEYS = "Unable to send keys";

export const ERR_NVDA_FAILED_TO_GET_SETTINGS = "Failed to get NVDA settings";
export const ERR_NVDA_FAILED_TO_SET_SETTING = "Failed to set NVDA setting";
export const ERR_NVDA_UNSUPPORTED_SETTING = "Unsupported NVDA setting: ";

export const ERR_FOCUS = "Unable to focus window";
export const ERR_FOCUS_NO_IDENTIFIER =
  "A window title or process id is required to focus a window";
export const ERR_LAUNCH = "Unable to launch application";
export const ERR_LAUNCH_WINDOW_TIMEOUT =
  "Timed out waiting for the application window to appear";
export const ERR_IS_FOREGROUND = "Unable to check the window state";
export const ERR_SESSION_FOCUS_LOST =
  "Focus left the application window; stopped so no keys are sent to another application";
export const ERR_SESSION_WINDOW_CLOSED =
  "The application window was closed during the session";
export const ERR_SESSION_KEY_INVALID =
  "A key must be text of 1 to 40 characters";
export const ERR_SESSION_KEY_BLOCKED =
  "This key is blocked because it would leave the application under test";
