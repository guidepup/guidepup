export const ERR_NVDA_NOT_INSTALLED =
  "NVDA is not installed\n\nPlease ensure you have run:\n\n\t- `npx @guidepup/setup setup` at least once on your machine to configure the OS\n\t- `npx @guidepup/setup install` at least once for this project to install screen reader assets";
export const ERR_NVDA_FAILED_TO_CREATE_GUIDEPUP_PREFERENCES =
  "Failed to create Guidepup preferences\n\nPlease ensure you have run:\n\n\t- `npx @guidepup/setup setup` at least once on your machine to configure the OS\n\t- `npx @guidepup/setup install` at least once for this project to install screen reader assets";
export const ERR_NVDA_NOT_SUPPORTED = "NVDA is not supported";
export const ERR_NVDA_ALREADY_RUNNING = "NVDA is already running";
export const ERR_NVDA_NOT_RUNNING = "NVDA is not running";
export const ERR_NVDA_CANNOT_BE_STARTED = "NVDA cannot be started";
export const ERR_NVDA_CANNOT_CONNECT = "Cannot connect to NVDA";
export const ERR_NVDA_RELAY_PORT_IN_USE =
  "Cannot start the NVDA relay: port 6837 on 127.0.0.1 is in use. Another Guidepup NVDA session may be running.";
export const ERR_NVDA_RELAY_CANNOT_LISTEN = "Cannot start the NVDA relay";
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
