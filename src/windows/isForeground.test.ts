import { ERR_FOCUS_NO_IDENTIFIER, ERR_IS_FOREGROUND } from "./errors";
import { isForeground } from "./isForeground";
import { runPowerShellScript } from "./runPowerShellScript";

jest.mock("./runPowerShellScript", () => ({
  runPowerShellScript: jest.fn(),
}));

const mockState = { alive: true, inForeground: true, title: "Test Título" };

describe("isForeground", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(runPowerShellScript).mockResolvedValue(JSON.stringify(mockState));
  });

  it("should return the parsed window state", async () => {
    await expect(isForeground({ windowTitle: "Test" })).resolves.toEqual(
      mockState,
    );
  });

  it("should pass the window title through the environment, never the script", async () => {
    await isForeground({ windowTitle: "unique-test-title" });

    expect(runPowerShellScript).toHaveBeenCalledWith(expect.any(String), {
      GUIDEPUP_WINDOW_TITLE: "unique-test-title",
      GUIDEPUP_PROCESS_ID: "",
    });
    expect(jest.mocked(runPowerShellScript).mock.calls[0][0]).not.toContain(
      "unique-test-title",
    );
  });

  it("should pass the process id through the environment", async () => {
    await isForeground({ processId: 0 });

    expect(runPowerShellScript).toHaveBeenCalledWith(expect.any(String), {
      GUIDEPUP_WINDOW_TITLE: "",
      GUIDEPUP_PROCESS_ID: "0",
    });
  });

  it("should read output as UTF-8 so accented titles survive", async () => {
    await isForeground({ windowTitle: "Test" });

    expect(jest.mocked(runPowerShellScript).mock.calls[0][0]).toContain(
      "[System.Text.Encoding]::UTF8",
    );
  });

  describe("when no window title or process id is provided", () => {
    it("should throw without running a script", async () => {
      await expect(isForeground({})).rejects.toThrow(ERR_FOCUS_NO_IDENTIFIER);

      expect(runPowerShellScript).not.toHaveBeenCalled();
    });
  });

  describe("when the script fails", () => {
    const mockError = new Error("test-error");

    beforeEach(() => {
      jest.mocked(runPowerShellScript).mockRejectedValue(mockError);
    });

    it("should throw a wrapped error", async () => {
      await expect(
        isForeground({ windowTitle: "Test" }),
      ).rejects.toMatchObject({
        message: ERR_IS_FOREGROUND,
        cause: mockError,
      });
    });
  });

  describe("when the output is not valid JSON", () => {
    beforeEach(() => {
      jest.mocked(runPowerShellScript).mockResolvedValue("not json");
    });

    it("should throw a wrapped error", async () => {
      await expect(
        isForeground({ windowTitle: "Test" }),
      ).rejects.toMatchObject({ message: ERR_IS_FOREGROUND });
    });
  });
});
