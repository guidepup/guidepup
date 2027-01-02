export interface CommandOptions {
  /**
   * Whether to capture the screen reader output:
   *
   * - `true` will enabled full capture.
   * - `"initial"` will capture the first "page" of output, but not any
   * subsequent content.
   * - `false` will disable capture.
   *
   * Default is `"initial"`.
   */
  capture?: true | false | "initial";

  /**
   * Options for how screen reader output is captured.
   */
  captureOptions?: CaptureOptions;

  /**
   * Number of times to retry.
   */
  retries?: number;

  /**
   * How long to wait until the command times out in ms.
   */
  timeout?: number;
}

export interface CaptureOptions {
  /**
   * How long to wait in ms for the first spoken phrase after a command.
   * A command's value overrides the one passed to `start()`. This does not
   * change how subsequent phrases are captured.
   *
   * A command that produces no speech takes this long to return, so a large
   * value slows down every silent command.
   *
   * NVDA and Orca default to `1000`. VoiceOver keeps its usual polling
   * behavior unless a timeout is set.
   */
  initialTimeout?: number;
}
