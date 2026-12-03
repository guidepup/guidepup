import { delay } from "../delay";

/**
 * Options controlling how long to wait for speech to settle.
 */
export interface WaitForSpeechToSettleOptions {
  /**
   * Minimum milliseconds to wait, so speech that starts late is not missed.
   * Defaults to 500.
   */
  minimum?: number;
  /**
   * Milliseconds the spoken phrase log must stay unchanged. Defaults to 400.
   */
  stable?: number;
  /**
   * Upper bound in milliseconds, only so a screen reader that never speaks does
   * not hang the caller. Defaults to 5000.
   */
  maximum?: number;
  /**
   * Polling interval in milliseconds. Defaults to 100.
   */
  interval?: number;
}

interface SpokenPhraseLog {
  spokenPhraseLog(): Promise<string[]>;
}

/**
 * [API Reference](https://www.guidepup.dev/docs/api/class-windows-wait-for-speech-to-settle)
 *
 * Waits until the screen reader has stopped adding to its spoken phrase log,
 * rather than waiting a fixed time per step.
 *
 * @param {SpokenPhraseLog} screenReader The screen reader to watch.
 * @param {WaitForSpeechToSettleOptions} options Timing options.
 */
export async function waitForSpeechToSettle(
  screenReader: SpokenPhraseLog,
  {
    minimum = 500,
    stable = 400,
    maximum = 5000,
    interval = 100,
  }: WaitForSpeechToSettleOptions = {},
): Promise<void> {
  let elapsed = 0;
  let unchanged = 0;
  let last = (await screenReader.spokenPhraseLog()).length;

  while (elapsed < maximum) {
    await delay(interval);
    elapsed += interval;

    const current = (await screenReader.spokenPhraseLog()).length;

    unchanged = current === last ? unchanged + interval : 0;
    last = current;

    if (elapsed >= minimum && unchanged >= stable) {
      return;
    }
  }
}
