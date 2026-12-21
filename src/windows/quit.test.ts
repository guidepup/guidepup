import { ERR_QUIT } from "./errors";
import { quit } from "./quit";
import { runVbsScript } from "./runVbsScript";

jest.mock("./runVbsScript", () => ({
  runVbsScript: jest.fn(),
}));

const mockApplication = "test-application";

const expectedScript = `set WshShell = CreateObject("WScript.Shell")
strApplication = Replace(WshShell.Environment("PROCESS").Item("GUIDEPUP_APPLICATION"), Chr(34), "")
WshShell.Run "%SystemRoot%\\System32\\taskkill.exe /im " & Chr(34) & strApplication & Chr(34),0,False
set WshShell = Nothing`;

describe("quit", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should run a vbs script to quit the application", async () => {
    await quit(mockApplication);

    expect(runVbsScript).toHaveBeenCalledWith(expectedScript, {
      GUIDEPUP_APPLICATION: mockApplication,
    });
  });

  it("should never interpolate the application into the script", async () => {
    const maliciousApplication =
      'x.exe""",0,False\nCreateObject("WScript.Shell").Run "calc';

    await quit(maliciousApplication);

    expect(runVbsScript).toHaveBeenCalledWith(expectedScript, {
      GUIDEPUP_APPLICATION: maliciousApplication,
    });
  });

  it("should strip double quotes so the application cannot escape the quoted taskkill argument", () => {
    expect(expectedScript).toContain(
      'Replace(WshShell.Environment("PROCESS").Item("GUIDEPUP_APPLICATION"), Chr(34), "")',
    );
  });

  describe("when running the vbs script throws an error", () => {
    const mockError = new Error("test-error");

    beforeEach(() => {
      jest.mocked(runVbsScript).mockRejectedValue(mockError);
    });

    it("should throw a wrapped error", async () => {
      let error;

      try {
        await quit(mockApplication);
      } catch (e) {
        error = e;
      }
      expect(error).toMatchObject({ message: ERR_QUIT, cause: mockError });
    });
  });
});
