export * from "./NVDA";
export type { KeyCodeCommand as WindowsKeyCodeCommand } from "./KeyCodeCommand";
export { KeyCodes as WindowsKeyCodes } from "./KeyCodes";
export type { KeystrokeCommand as WindowsKeystrokeCommand } from "./KeystrokeCommand";
export { Modifiers as WindowsModifiers } from "./Modifiers";
export { activate as windowsActivate } from "./activate";
export { focus as windowsFocus } from "./focus";
export type { WindowsFocusOptions } from "./focus";
export { isForeground as windowsIsForeground } from "./isForeground";
export type { WindowsForegroundState } from "./isForeground";
export {
  windowsApplicationSession,
} from "./applicationSession";
export type {
  WindowsApplicationSession,
  WindowsApplicationSessionOptions,
  WindowsApplicationStep,
  WindowsApplicationWalk,
  WindowsApplicationWalkOptions,
} from "./applicationSession";
export { waitForSpeechToSettle as windowsWaitForSpeechToSettle } from "./waitForSpeechToSettle";
export type { WaitForSpeechToSettleOptions as WindowsWaitForSpeechToSettleOptions } from "./waitForSpeechToSettle";
export { launch as windowsLaunch } from "./launch";
export type { WindowsApplication, WindowsLaunchOptions } from "./launch";
export { quit as windowsQuit } from "./quit";
