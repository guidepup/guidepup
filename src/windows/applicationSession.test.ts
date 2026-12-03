import {
  ERR_SESSION_FOCUS_LOST,
  ERR_SESSION_KEY_BLOCKED,
  ERR_SESSION_KEY_INVALID,
  ERR_SESSION_WINDOW_CLOSED,
} from "./errors";
import { resolveSessionKey, windowsApplicationSession } from "./applicationSession";
import { focus } from "./focus";
import { isForeground } from "./isForeground";
import { waitForSpeechToSettle } from "./waitForSpeechToSettle";

jest.mock("./focus", () => ({ focus: jest.fn() }));
jest.mock("./isForeground", () => ({ isForeground: jest.fn() }));
jest.mock("./waitForSpeechToSettle", () => ({
  waitForSpeechToSettle: jest.fn(),
}));

const target = { windowTitle: "Test App" };

let log: string[];
let phrasesPerPress: string[][];

const screenReader = {
  press: jest.fn(),
  perform: jest.fn(),
  spokenPhraseLog: jest.fn(async () => log),
  clearSpokenPhraseLog: jest.fn(async () => {
    log = [];
  }),
};

const asScreenReader = () =>
  screenReader as unknown as Parameters<typeof windowsApplicationSession>[0];

describe("resolveSessionKey", () => {
  it.each([
    ["Tab", "Tab"],
    ["tab", "Tab"],
    ["esc", "Escape"],
    ["down", "ArrowDown"],
    ["shift+tab", "Shift+Tab"],
    ["hyper+a", "hyper+a"],
    ["ctrl+a", "Control+a"],
    ["Alt+Down", "Alt+ArrowDown"],
    [" Enter ", "Enter"],
    ["F6", "F6"],
  ])("should resolve %s to %s", (key, expected) => {
    expect(resolveSessionKey(key)).toBe(expected);
  });

  it.each(["", "   ", "+", " + ", "a".repeat(41)])("should refuse %j", (key) => {
    expect(() => resolveSessionKey(key)).toThrow(ERR_SESSION_KEY_INVALID);
  });

  it("should refuse a non-string key", () => {
    expect(() => resolveSessionKey(undefined as unknown as string)).toThrow(
      ERR_SESSION_KEY_INVALID,
    );
  });

  it.each([
    "Win+R",
    "windows+d",
    "meta+e",
    "Alt+F4",
    "alt+tab",
    "Alt+Escape",
    "Ctrl+Alt+Delete",
    "control+alt+del",
    "Ctrl+Esc",
    "Ctrl+Shift+Escape",
  ])("should block the system shortcut %s", (key) => {
    expect(() => resolveSessionKey(key)).toThrow(ERR_SESSION_KEY_BLOCKED);
  });
});

describe("windowsApplicationSession", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    log = [];
    phrasesPerPress = [];

    jest.mocked(focus).mockResolvedValue();
    jest.mocked(waitForSpeechToSettle).mockResolvedValue();
    jest
      .mocked(isForeground)
      .mockResolvedValue({ alive: true, inForeground: true, title: "Test App" });

    screenReader.press.mockImplementation(async () => {
      log = phrasesPerPress.shift() ?? [];
    });
    screenReader.perform.mockImplementation(async () => {
      log = phrasesPerPress.shift() ?? [];
    });
  });

  it("should focus the window and report what was announced", async () => {
    jest.mocked(focus).mockImplementation(async () => {
      log = ["Test App", "", "window"];
    });

    const session = await windowsApplicationSession(asScreenReader(), target);

    expect(focus).toHaveBeenCalledWith(target);
    expect(session.initialPhrases).toEqual(["Test App", "window"]);
    expect(screenReader.clearSpokenPhraseLog).toHaveBeenCalled();
  });

  it("should pass the settle options through, keeping them out of the window target", async () => {
    const settle = { minimum: 1 };

    await windowsApplicationSession(asScreenReader(), { ...target, settle });

    expect(waitForSpeechToSettle).toHaveBeenCalledWith(screenReader, settle);
    expect(focus).toHaveBeenCalledWith(target);
    expect(isForeground).not.toHaveBeenCalledWith(
      expect.objectContaining({ settle }),
    );
  });

  describe("press", () => {
    it("should press the key and return what was spoken", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      phrasesPerPress = [["Name, edit", "blank"]];

      const steps = await session.press("tab");

      expect(screenReader.press).toHaveBeenCalledWith("Tab");
      expect(steps).toEqual([
        { step: 1, phrase: "Name, edit | blank", phrases: ["Name, edit", "blank"] },
      ]);
    });

    it("should press a key several times", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      phrasesPerPress = [["one"], ["two"], []];

      const steps = await session.press("Shift+Tab", { count: 3 });

      expect(steps.map(({ phrase }) => phrase)).toEqual(["one", "two", ""]);
      expect(screenReader.press).toHaveBeenCalledTimes(3);
    });

    it("should refuse a blocked key before sending anything", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      await expect(session.press("Alt+F4")).rejects.toThrow(
        ERR_SESSION_KEY_BLOCKED,
      );

      expect(screenReader.press).not.toHaveBeenCalled();
    });
  });

  describe("perform", () => {
    it("should perform the command and return what was spoken", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      phrasesPerPress = [["Test App"]];

      const command = { keyCode: [] } as never;
      const step = await session.perform(command);

      expect(screenReader.perform).toHaveBeenCalledWith(command);
      expect(step).toEqual({ step: 1, phrase: "Test App", phrases: ["Test App"] });
    });
  });

  describe("read", () => {
    it("should return and clear what was spoken since the last step", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      log = ["late", "", "speech"];

      await expect(session.read()).resolves.toEqual(["late", "speech"]);
      expect(log).toEqual([]);
    });
  });

  describe("refocus", () => {
    it("should focus again and return the announcement", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      jest.mocked(focus).mockImplementation(async () => {
        log = ["back"];
      });

      await expect(session.refocus()).resolves.toEqual(["back"]);
    });
  });

  describe("walk", () => {
    it("should stop when the same phrase repeats twice more", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      phrasesPerPress = [["a"], ["b"], ["end"], ["end"], ["end"], ["never"]];

      const { steps, stoppedBy } = await session.walk("Tab");

      expect(stoppedBy).toBe("repeated");
      expect(steps.map(({ phrase }) => phrase)).toEqual([
        "a",
        "b",
        "end",
        "end",
        "end",
      ]);
    });

    it("should not stop on a single legitimate repeat", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      phrasesPerPress = [["link"], ["link"], ["other"], ["x"]];

      const { steps, stoppedBy } = await session.walk("Tab", { maximum: 4 });

      expect(stoppedBy).toBe("maximum");
      expect(steps).toHaveLength(4);
    });

    it("should stop when a full lap comes round again, as Tab does when focus wraps", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      // Focus starts outside the lap ("window"), then the same lap twice.
      phrasesPerPress = [
        ["window"], ["a"], ["b"], ["c"],
        ["a"], ["b"], ["c"],
        ["never"],
      ];

      const { steps, stoppedBy, cycleLength } = await session.walk("Tab");

      expect(stoppedBy).toBe("cycle");
      expect(cycleLength).toBe(3);
      expect(steps).toHaveLength(7);
    });

    it("should not mistake an unfinished lap for a cycle", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      phrasesPerPress = [["a"], ["b"], ["c"], ["a"], ["b"], ["d"]];

      const { stoppedBy, cycleLength } = await session.walk("Tab", {
        maximum: 6,
      });

      expect(stoppedBy).toBe("maximum");
      expect(cycleLength).toBeUndefined();
    });

    it("should honour a custom repeat count", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      phrasesPerPress = [["end"], ["end"], ["more"]];

      const { steps, stoppedBy } = await session.walk("Tab", { repeats: 1 });

      expect(stoppedBy).toBe("repeated");
      expect(steps).toHaveLength(2);
    });

    it("should refuse a blocked key", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      await expect(session.walk("Win+R")).rejects.toThrow(
        ERR_SESSION_KEY_BLOCKED,
      );
    });
  });

  describe("the foreground guard", () => {
    it("should not send the key when the window is not in front", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      jest.mocked(isForeground).mockResolvedValue({
        alive: true,
        inForeground: false,
        title: "Settings",
      });

      await expect(session.press("Tab")).rejects.toThrow(
        `${ERR_SESSION_FOCUS_LOST}: "Settings"`,
      );

      expect(screenReader.press).not.toHaveBeenCalled();
    });

    it("should report when focus is lost during the step", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      jest
        .mocked(isForeground)
        .mockResolvedValueOnce({ alive: true, inForeground: true, title: "Test App" })
        .mockResolvedValueOnce({ alive: true, inForeground: false, title: "Other" });

      await expect(session.press("Tab", { count: 3 })).rejects.toThrow(
        ERR_SESSION_FOCUS_LOST,
      );

      expect(screenReader.press).toHaveBeenCalledTimes(1);
    });

    it("should report when the window was closed", async () => {
      const session = await windowsApplicationSession(asScreenReader(), target);

      jest
        .mocked(isForeground)
        .mockResolvedValue({ alive: false, inForeground: false, title: "" });

      await expect(session.perform({} as never)).rejects.toThrow(
        ERR_SESSION_WINDOW_CLOSED,
      );

      expect(screenReader.perform).not.toHaveBeenCalled();
    });
  });
});
