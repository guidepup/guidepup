import { DEFAULT_RUNNING_TIMEOUT } from "../../constants";
import { ERR_NVDA_RUNNING_TIMEOUT } from "../errors";
import { waitForCondition } from "../../waitForCondition";
import { waitForRunning } from "./waitForRunning";

jest.mock("../../waitForCondition", () => ({
  waitForCondition: jest.fn(),
}));

describe("waitForRunning", () => {
  const relayStub = { isConnected: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();

    await waitForRunning(relayStub);
  });

  it("should wait for NVDA to join the relay with a 30s timeout", () => {
    expect(waitForCondition).toHaveBeenCalledWith(expect.any(Function), {
      pollTimeout: DEFAULT_RUNNING_TIMEOUT,
      timeoutErrorMessage: ERR_NVDA_RUNNING_TIMEOUT,
    });

    relayStub.isConnected.mockReturnValue(true);

    const condition = jest.mocked(waitForCondition).mock.calls[0][0];

    expect(condition()).toBe(true);
    expect(relayStub.isConnected).toHaveBeenCalled();
  });
});
