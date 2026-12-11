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
   * Options for how screen reader output is captured. Supported by NVDA.
   *
   * Set on `start()` to change the default for every command, or on a single
   * command to override it for that command.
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
   * How long to wait in ms for the first spoken phrase after a command, while
   * no phrase has been spoken yet. Once a phrase is spoken, capture continues
   * until 1000 ms pass with no further phrase, as before.
   *
   * A command that produces no speech takes this long to return, so a large
   * value slows down every silent command, and `stop()` waits for a command
   * in flight.
   *
   * Must be a finite number of ms from `0`.
   * Default is `1000`.
   */
  initialTimeout?: number;
}
