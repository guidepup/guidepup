import {
  deleteGuidepupNVDAPid,
  isGuidepupNVDARunning,
  writeGuidepupNVDAPid,
} from "./guidepupNVDAPid";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { getGuidepupNVDAInstallationPath } from "./getGuidepupNVDAInstallationPath";
import { join } from "node:path";
import { resolveSessionUserConfigPath } from "./config";

jest.mock("node:fs", () => ({
  readFileSync: jest.fn(),
  rmSync: jest.fn(),
  writeFileSync: jest.fn(),
}));
jest.mock("node:child_process", () => ({
  execFile: jest.fn(),
}));
jest.mock("./config", () => ({
  resolveSessionUserConfigPath: jest.fn(),
}));
jest.mock("./getGuidepupNVDAInstallationPath", () => ({
  getGuidepupNVDAInstallationPath: jest.fn(),
}));
jest.mock("../resolveSystem32Path", () => ({
  resolveSystem32Path: (executable: string) =>
    `C:\\Windows\\System32\\${executable}`,
}));

const sessionPathDummy = "test-session-user-config";
const pidFilePath = join(sessionPathDummy, "guidepup-nvda.pid");
const guidepupNVDAPath =
  "C:\\Users\\test\\AppData\\Local\\guidepup\\nvda\\all\\test\\extracted\\nvda.exe";

type ExecFileCallback = (error: Error | null, stdout: string) => void;

const mockProcessPath = (error: Error | null, stdout: string) => {
  jest.mocked(execFile).mockImplementation(((
    _file: string,
    _args: string[],
    _options: unknown,
    callback: ExecFileCallback,
  ) => {
    callback(error, stdout);
  }) as unknown as typeof execFile);
};

describe("guidepupNVDAPid", () => {
  let killSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();

    jest.mocked(resolveSessionUserConfigPath).mockReturnValue(sessionPathDummy);
    jest
      .mocked(getGuidepupNVDAInstallationPath)
      .mockReturnValue(guidepupNVDAPath);

    killSpy = jest.spyOn(process, "kill").mockReturnValue(true);
  });

  afterEach(() => {
    killSpy.mockRestore();
  });

  describe("writeGuidepupNVDAPid", () => {
    it("should write the process id to the session config folder", () => {
      writeGuidepupNVDAPid(1234);

      expect(writeFileSync).toHaveBeenCalledWith(pidFilePath, "1234");
    });

    it("should do nothing without a process id", () => {
      writeGuidepupNVDAPid(undefined);

      expect(writeFileSync).not.toHaveBeenCalled();
    });

    it("should not throw when the file cannot be written", () => {
      jest.mocked(writeFileSync).mockImplementationOnce(() => {
        throw new Error("test-error");
      });

      expect(() => writeGuidepupNVDAPid(1234)).not.toThrow();
    });
  });

  describe("deleteGuidepupNVDAPid", () => {
    it("should delete the process id file from the session config folder", () => {
      deleteGuidepupNVDAPid();

      expect(rmSync).toHaveBeenCalledWith(pidFilePath);
    });

    it("should not throw when the file cannot be deleted", () => {
      jest.mocked(rmSync).mockImplementationOnce(() => {
        throw new Error("test-error");
      });

      expect(() => deleteGuidepupNVDAPid()).not.toThrow();
    });
  });

  describe("isGuidepupNVDARunning", () => {
    describe("when there is no process id file", () => {
      beforeEach(() => {
        jest.mocked(readFileSync).mockImplementation(() => {
          throw new Error("ENOENT");
        });
      });

      it("should return false", async () => {
        expect(await isGuidepupNVDARunning()).toBe(false);
        expect(killSpy).not.toHaveBeenCalled();
      });
    });

    describe.each`
      description    | contents
      ${"empty"}     | ${""}
      ${"not a pid"} | ${"abc"}
      ${"zero"}      | ${"0"}
      ${"negative"}  | ${"-5"}
      ${"unsafe"}    | ${`${Number.MAX_SAFE_INTEGER}0`}
      ${"injection"} | ${"1; Stop-Computer"}
    `("when the file is $description", ({ contents }) => {
      beforeEach(() => {
        jest.mocked(readFileSync).mockReturnValue(contents);
      });

      it("should return false without checking any process", async () => {
        expect(await isGuidepupNVDARunning()).toBe(false);
        expect(killSpy).not.toHaveBeenCalled();
        expect(execFile).not.toHaveBeenCalled();
      });
    });

    describe("when the recorded process is not running", () => {
      beforeEach(() => {
        jest.mocked(readFileSync).mockReturnValue("1234");
        killSpy.mockImplementation(() => {
          throw Object.assign(new Error("ESRCH"), { code: "ESRCH" });
        });
      });

      it("should return false without reading its path", async () => {
        expect(await isGuidepupNVDARunning()).toBe(false);
        expect(execFile).not.toHaveBeenCalled();
      });
    });

    describe("when the recorded process is running", () => {
      beforeEach(() => {
        jest.mocked(readFileSync).mockReturnValue("1234\r\n");
      });

      describe("when it runs Guidepup's NVDA", () => {
        beforeEach(() => {
          mockProcessPath(null, `${guidepupNVDAPath.toUpperCase()}\r\n`);
        });

        it("should return true", async () => {
          expect(await isGuidepupNVDARunning()).toBe(true);
          expect(readFileSync).toHaveBeenCalledWith(pidFilePath, "utf8");
          expect(killSpy).toHaveBeenCalledWith(1234, 0);
        });

        it("should read the path with the system PowerShell", async () => {
          await isGuidepupNVDARunning();

          expect(execFile).toHaveBeenCalledWith(
            "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
            [
              "-NoProfile",
              "-NonInteractive",
              "-Command",
              "(Get-Process -Id 1234 -ErrorAction SilentlyContinue).Path",
            ],
            { timeout: 5000, windowsHide: true },
            expect.any(Function),
          );
        });
      });

      describe("when the process id was reused by another program", () => {
        beforeEach(() => {
          mockProcessPath(null, "C:\\Program Files\\NVDA\\nvda.exe\r\n");
        });

        it("should return false", async () => {
          expect(await isGuidepupNVDARunning()).toBe(false);
        });
      });

      describe("when the process cannot be signalled", () => {
        beforeEach(() => {
          killSpy.mockImplementation(() => {
            throw Object.assign(new Error("EPERM"), { code: "EPERM" });
          });
          mockProcessPath(null, guidepupNVDAPath);
        });

        it("should return true when it runs Guidepup's NVDA", async () => {
          expect(await isGuidepupNVDARunning()).toBe(true);
        });
      });

      describe("when the path cannot be read", () => {
        beforeEach(() => {
          mockProcessPath(new Error("test-error"), "");
        });

        it("should return false", async () => {
          expect(await isGuidepupNVDARunning()).toBe(false);
        });
      });

      describe("when Guidepup's NVDA is not installed", () => {
        beforeEach(() => {
          jest.mocked(getGuidepupNVDAInstallationPath).mockReturnValue(null);
        });

        it("should return false without reading the path", async () => {
          expect(await isGuidepupNVDARunning()).toBe(false);
          expect(execFile).not.toHaveBeenCalled();
        });
      });
    });
  });
});
