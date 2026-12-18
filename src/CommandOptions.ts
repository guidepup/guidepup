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
   * until 1000ms pass with no further phrase.
   *
   * A command that produces no speech takes this long to return, so a large
   * value slows down every silent command.
   *
   * Default is `1000`.
   */
  initialTimeout?: number;
}
