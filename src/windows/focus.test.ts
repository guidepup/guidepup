import { ERR_FOCUS, ERR_FOCUS_NO_IDENTIFIER } from "./errors";
import { focus } from "./focus";
import { runPowerShellScript } from "./runPowerShellScript";

jest.mock("./runPowerShellScript", () => ({
  runPowerShellScript: jest.fn(),
}));

describe("focus", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should focus by window title passing it through the environment", async () => {
    await focus({ windowTitle: 'My "App"; Remove-Item *' });

    expect(runPowerShellScript).toHaveBeenCalledWith(expect.any(String), {
      GUIDEPUP_WINDOW_TITLE: 'My "App"; Remove-Item *',
      GUIDEPUP_PROCESS_ID: "",
    });
  });

  it("should never interpolate the window title into the script", async () => {
    await focus({ windowTitle: "unique-test-window-title" });

    const [script] = jest.mocked(runPowerShellScript).mock.calls[0];

    expect(script).not.toContain("unique-test-window-title");
  });

  it("should confirm the window reached the foreground rather than trusting the activation request", async () => {
    await focus({ windowTitle: "test-window-title" });

    const [script] = jest.mocked(runPowerShellScript).mock.calls[0];

    expect(script).toContain("GetForegroundWindow()");
    expect(script).toContain("exit 3");
  });

  it("should focus by process id", async () => {
    await focus({ processId: 1234 });

    expect(runPowerShellScript).toHaveBeenCalledWith(expect.any(String), {
      GUIDEPUP_WINDOW_TITLE: "",
      GUIDEPUP_PROCESS_ID: "1234",
    });
  });

  it("should focus by process id 0 rather than treating it as missing", async () => {
    await focus({ processId: 0 });

    expect(runPowerShellScript).toHaveBeenCalledWith(expect.any(String), {
      GUIDEPUP_WINDOW_TITLE: "",
      GUIDEPUP_PROCESS_ID: "0",
    });
  });

  describe("when no window title or process id is provided", () => {
    it("should throw without running a script", async () => {
      await expect(focus({})).rejects.toThrow(ERR_FOCUS_NO_IDENTIFIER);

      expect(runPowerShellScript).not.toHaveBeenCalled();
    });
  });

  describe("when running the script throws an error", () => {
    const mockError = new Error("test-error");

    beforeEach(() => {
      jest.mocked(runPowerShellScript).mockRejectedValue(mockError);
    });

    it("should throw a wrapped error", async () => {
      let error;

      try {
        await focus({ windowTitle: "test-window-title" });
      } catch (e) {
        error = e;
      }

      expect(error).toMatchObject({ message: ERR_FOCUS, cause: mockError });
    });
  });
});
