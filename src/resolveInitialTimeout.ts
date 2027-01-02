import type { CaptureOptions } from "./CommandOptions";
import { ERR_INVALID_INITIAL_TIMEOUT } from "./errors";

export function resolveInitialTimeout(
  options?: CaptureOptions,
  defaults?: CaptureOptions,
): number | undefined {
  const { initialTimeout = defaults?.initialTimeout } = options ?? {};

  if (
    initialTimeout !== undefined &&
    (!Number.isFinite(initialTimeout) || initialTimeout < 0)
  ) {
    throw new RangeError(ERR_INVALID_INITIAL_TIMEOUT);
  }

  return initialTimeout;
}
