import { waitForSpeechToSettle } from "./waitForSpeechToSettle";

const fast = { minimum: 20, stable: 10, maximum: 200, interval: 5 };

describe("waitForSpeechToSettle", () => {
  it("should return once the log is stable after the minimum", async () => {
    const spokenPhraseLog = jest.fn().mockResolvedValue(["a"]);
    const start = Date.now();

    await waitForSpeechToSettle({ spokenPhraseLog }, fast);

    expect(Date.now() - start).toBeLessThan(150);
    expect(spokenPhraseLog.mock.calls.length).toBeGreaterThan(2);
  });

  it("should keep waiting while the log is still growing", async () => {
    let length = 0;
    const spokenPhraseLog = jest.fn(async () => {
      // Grows for the first 12 polls, then stops.
      length = Math.min(length + 1, 12);

      return new Array(length).fill("a");
    });

    await waitForSpeechToSettle({ spokenPhraseLog }, fast);

    expect(spokenPhraseLog.mock.calls.length).toBeGreaterThan(13);
  });

  it("should give up at the maximum if the log never settles", async () => {
    let length = 0;
    const spokenPhraseLog = jest.fn(async () => new Array(++length).fill("a"));

    await waitForSpeechToSettle(
      { spokenPhraseLog },
      { minimum: 10, stable: 1000, maximum: 30, interval: 5 },
    );

    // initial read + one per interval up to the maximum
    expect(spokenPhraseLog).toHaveBeenCalledTimes(7);
  });

  it("should use sensible defaults", async () => {
    jest.useFakeTimers();

    const spokenPhraseLog = jest.fn().mockResolvedValue([]);
    const settled = waitForSpeechToSettle({ spokenPhraseLog });

    await jest.advanceTimersByTimeAsync(500);
    await settled;

    jest.useRealTimers();

    // initial read + 5 polls of 100ms: minimum 500ms met, stable 400ms met.
    expect(spokenPhraseLog).toHaveBeenCalledTimes(6);
  });
});
