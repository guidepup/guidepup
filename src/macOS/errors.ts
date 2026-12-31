export const ERR_MACOS_VERSION_NOT_SUPPORTED = "macOS version not supported";
export const ERR_VOICE_OVER_NOT_SUPPORTED = "VoiceOver not supported";
export const ERR_VOICE_OVER_ALREADY_RUNNING = "VoiceOver already running";
export const ERR_VOICE_OVER_FAILED_TO_MOUNT_GUIDEPUP_PREFERENCES =
  "Failed to mount Guidepup preferences\n\nPlease ensure you have run:\n\n\t- `npx @guidepup/setup setup` at least once on your machine to configure the OS\n\t- `npx @guidepup/setup install` at least once for this project to install screen reader assets";
export const ERR_VOICE_OVER_NOT_RUNNING = "VoiceOver not running";
export const ERR_VOICE_OVER_CANNOT_BE_STARTED = "VoiceOver cannot be started";
export const ERR_VOICE_OVER_START_INTERRUPTED =
  "Interrupted while starting VoiceOver";

export const ERR_VOICE_OVER_RUNNING_TIMEOUT =
  "Timed out waiting for VoiceOver to be running";
export const ERR_VOICE_OVER_NOT_RUNNING_TIMEOUT =
  "Timed out waiting for VoiceOver to not be running";
export const ERR_VOICE_OVER_SAVED_TIMEOUT =
  "Timed out waiting for VoiceOver to save file";

export const ERR_VOICE_OVER_CLICK = "VoiceOver unable to click";
export const ERR_VOICE_OVER_MOVE = "VoiceOver unable to move";
export const ERR_VOICE_OVER_PERFORM_ACTION =
  "VoiceOver unable to perform action";
export const ERR_VOICE_OVER_PERFORM_COMMAND =
  "VoiceOver unable to perform command";
export const ERR_VOICE_OVER_COPY_LAST_SPOKEN_PHRASE =
  "VoiceOver unable to copy the last spoken phrase";
export const ERR_VOICE_OVER_SAVE_LAST_SPOKEN_PHRASE =
  "VoiceOver unable to save the last spoken phrase";
export const ERR_VOICE_OVER_GET_LAST_SPOKEN_PHRASE =
  "VoiceOver unable to get the last spoken phrase";
export const ERR_VOICE_OVER_GET_ITEM_TEXT =
  "VoiceOver unable to get the item text";
export const ERR_VOICE_OVER_TAKE_SCREENSHOT =
  "VoiceOver unable to take a screenshot";

export const ERR_VOICE_OVER_FAILED_TO_GET_SETTINGS =
  "Failed to get VoiceOver settings";
export const ERR_VOICE_OVER_FAILED_TO_SET_SETTING =
  "Failed to set VoiceOver setting";

export const ERR_PREFIX_ACTIVATE = "Unable to activate application: ";
export const ERR_PREFIX_ACTIVATE_ID = "Unable to activate application by ID: ";
export const ERR_PREFIX_SEND_KEYS = "Unable to send keys: ";
export const ERR_PREFIX_QUIT = "Unable to quit application: ";
export const ERR_PREFIX_INVALID_MODIFIER = "Invalid modifier: ";
export const ERR_PREFIX_INVALID_KEY_CODE = "Invalid key code: ";
export const ERR_PREFIX_VOICE_OVER_PORTABLE_PREFERENCES_NOT_REPLACED =
  "Guidepup did not create this file or folder, so it won't replace it. Move it elsewhere and try again: ";
