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
   * Use a finite, non-negative number. Invalid values throw a `RangeError`.
   * A large value slows down commands that produce no speech.
   *
   * NVDA and Orca default to `1000` ms. By default VoiceOver checks once
   * after `50` ms in `"initial"` mode. With `capture: true`, it checks up to
   * 100 times at 50 ms intervals for the first phrase (about 5000 ms,
   * excluding the time it takes to read the output).
   */
  initialTimeout?: number;
}
