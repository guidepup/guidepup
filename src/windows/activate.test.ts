import { activate } from "./activate";
import { basename } from "path";
import { ERR_ACTIVATE } from "./errors";
import { runVbsScript } from "./runVbsScript";

jest.mock("./runVbsScript", () => ({
  runVbsScript: jest.fn(),
}));

const mockApplicationPath = "test\\application\\path";
const mockApplicationWindowTitle = "test-application-window-title";

describe("activate", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should run a vbs script to activate the application", async () => {
    await activate(mockApplicationPath, mockApplicationWindowTitle);

    expect(runVbsScript).toHaveBeenCalledWith(expect.any(String), {
      GUIDEPUP_APPLICATION_PATH: mockApplicationPath,
      GUIDEPUP_PROCESS_NAME: basename(mockApplicationPath),
      GUIDEPUP_WINDOW_TITLE: mockApplicationWindowTitle,
    });
  });

  it("should read the values from the environment in the script", async () => {
    await activate(mockApplicationPath, mockApplicationWindowTitle);

    const script = jest.mocked(runVbsScript).mock.calls[0][0];

    expect(script).toContain('ProcessEnv.Item("GUIDEPUP_APPLICATION_PATH")');
    expect(script).toContain('ProcessEnv.Item("GUIDEPUP_WINDOW_TITLE")');
    expect(script).toContain("Get-Process $env:GUIDEPUP_PROCESS_NAME");
    expect(script).toContain("-Match $env:GUIDEPUP_WINDOW_TITLE");
  });

  it("should escape the application path for the WQL query", async () => {
    await activate(mockApplicationPath, mockApplicationWindowTitle);

    expect(jest.mocked(runVbsScript).mock.calls[0][0]).toContain(
      "like '%\" & EscapeWqlString(strExecutablePath) & \"%'",
    );
  });

  it("should run the same script whatever values are provided", async () => {
    await activate(mockApplicationPath, mockApplicationWindowTitle);
    await activate(
      'evil.exe" & CreateObject("WScript.Shell").Run("calc") & "',
      "'; Start-Process calc; '",
    );

    const [[firstScript], [secondScript]] =
      jest.mocked(runVbsScript).mock.calls;

    expect(secondScript).toEqual(firstScript);
    expect(secondScript).not.toContain("calc");
  });

  describe("when running the vbs script throws an error", () => {
    const mockError = new Error("test-error");

    beforeEach(() => {
      jest.mocked(runVbsScript).mockRejectedValue(mockError);
    });

    it("should throw a wrapped error", async () => {
      let error;

      try {
        await activate(mockApplicationPath, mockApplicationWindowTitle);
      } catch (e) {
        error = e;
      }
      expect(error).toMatchObject({ message: ERR_ACTIVATE, cause: mockError });
    });
  });
});
