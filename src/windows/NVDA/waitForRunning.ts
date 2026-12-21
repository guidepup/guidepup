import { DEFAULT_RUNNING_TIMEOUT } from "../../constants";
import { ERR_NVDA_RUNNING_TIMEOUT } from "../errors";
import type { NVDARelay } from "./NVDARelay";
import { waitForCondition } from "../../waitForCondition";

/**
 * Wait until Guidepup's NVDA has joined the relay. NVDA does not listen on a
 * port, so joining is the signal that it is running and ready.
 */
export async function waitForRunning(
  relay: Pick<NVDARelay, "isConnected">,
): Promise<void> {
  return await waitForCondition(() => relay.isConnected(), {
    pollTimeout: DEFAULT_RUNNING_TIMEOUT,
    timeoutErrorMessage: ERR_NVDA_RUNNING_TIMEOUT,
  });
}
