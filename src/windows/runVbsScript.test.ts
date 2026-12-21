import { ChildProcess, ExecException, execFile } from "child_process";
import { sep, win32 } from "path";
import { DEFAULT_MAX_BUFFER } from "../constants";
import { promises } from "fs";
import { runVbsScript } from "./runVbsScript";
import { tmpdir } from "os";

jest.mock("child_process", () => ({
  execFile: jest.fn(),
}));

jest.mock("fs", () => ({
  promises: {
    mkdtemp: jest.fn(),
    realpath: jest.fn(),
    rm: jest.fn(),
    writeFile: jest.fn(),
  },
}));

const script = "test-script";

const childStub = {
  stdin: {
    end: jest.fn(),
  },
};

const dirStub = "test-dir";
const tmpdirStub = "test-tmpdir";

const mockExecFile = jest.mocked(execFile);
const mockMkdtemp = jest.mocked(promises.mkdtemp);
const mockRealpath = jest.mocked(promises.realpath);
const mockRm = jest.mocked(promises.rm);
const mockWriteFile = jest.mocked(promises.writeFile);

describe("runVbsScript", () => {
  let resultPromise: Promise<string | void>;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("when called", () => {
    beforeEach(() => {
      mockExecFile.mockReturnValue(childStub as unknown as ChildProcess);
      mockMkdtemp.mockResolvedValue(dirStub);
      mockRealpath.mockResolvedValue(tmpdirStub);

      resultPromise = runVbsScript(script);
    });

    afterEach(async () => {
      (
        mockExecFile.mock.calls[0][3] as (
          error: ExecException | null,
          stdout: string,
          stderr: string
        ) => void
      )(null, "", "");

      try {
        await resultPromise;
      } catch {
        // swallow
      }
    });

    it("should get the real path of the tmpdir for the os", () => {
      expect(mockRealpath).toHaveBeenCalledWith(tmpdir());
    });

    it("should create a new temporary directory based on the os tmpdir", () => {
      expect(mockMkdtemp).toHaveBeenCalledWith(tmpdirStub + sep);
    });

    it("should create a vbs file in the temporary directory with the provided script contents", () => {
      expect(mockWriteFile).toHaveBeenCalledWith(
        dirStub + sep + "script.vbs",
        script
      );
    });

    it("should spawn the system cscript by absolute path as a new process, using a max buffer of 100mb", () => {
      expect(execFile).toHaveBeenCalledWith(
        win32.join(
          process.env.SystemRoot ?? process.env.windir ?? "C:\\Windows",
          "System32",
          "cscript.exe"
        ),
        [expect.any(String)],
        {
          env: process.env,
          maxBuffer: DEFAULT_MAX_BUFFER,
        },
        expect.any(Function)
      );
    });

    it("should end the stdin", () => {
      expect(childStub.stdin.end).toHaveBeenCalled();
    });

    describe("when the script completes", () => {
      describe("and it errored", () => {
        const error = new Error("test-error");

        beforeEach(() => {
          (
            mockExecFile.mock.calls[0][3] as (
              error: ExecException | null,
              stdout: string,
              stderr: string
            ) => void
          )(error, "", "");
        });

        it("should reject with the error", async () => {
          await expect(resultPromise).rejects.toEqual(error);
        });

        it("should delete the temporary directory", async () => {
          try {
            await resultPromise;
          } catch {
            // swallow
          }

          expect(mockRm).toHaveBeenCalledWith(dirStub, { recursive: true });
        });
      });
    });

    describe("and it outputted a value", () => {
      const stdout = "test-stdout";

      beforeEach(() => {
        (
          mockExecFile.mock.calls[0][3] as (
            error: ExecException | null,
            stdout: string,
            stderr: string
          ) => void
        )(null, `\n ${stdout} \t\n  `, "");
      });

      it("should resolve with the whitespace trimmed output", async () => {
        await expect(resultPromise).resolves.toEqual(stdout);
      });

      it("should delete the temporary directory", async () => {
        await resultPromise;

        expect(mockRm).toHaveBeenCalledWith(dirStub, { recursive: true });
      });
    });

    describe("and it didn't output a value", () => {
      beforeEach(() => {
        (
          mockExecFile.mock.calls[0][3] as (
            error: ExecException | null,
            stdout: string,
            stderr: string
          ) => void
        )(null, "", "");
      });

      it("should resolve with no value", async () => {
        await expect(resultPromise).resolves.toEqual(undefined);
      });

      it("should delete the temporary directory", async () => {
        await resultPromise;

        expect(mockRm).toHaveBeenCalledWith(dirStub, { recursive: true });
      });
    });
  });

  describe("when called with variables", () => {
    const originalSystemRoot = process.env.SystemRoot;

    beforeEach(async () => {
      process.env.SystemRoot = "D:\\WinNT";

      mockExecFile.mockImplementation(((_file, _args, _options, callback) => {
        callback(null, "", "");

        return childStub;
      }) as unknown as typeof execFile);
      mockMkdtemp.mockResolvedValue(dirStub);
      mockRealpath.mockResolvedValue(tmpdirStub);

      await runVbsScript(script, { TEST_VARIABLE: 'test "value"' });
    });

    afterEach(() => {
      if (originalSystemRoot === undefined) {
        delete process.env.SystemRoot;
      } else {
        process.env.SystemRoot = originalSystemRoot;
      }
    });

    it("should resolve cscript from the system root", () => {
      expect(mockExecFile.mock.calls[0][0]).toEqual(
        "D:\\WinNT\\System32\\cscript.exe"
      );
    });

    it("should expose the variables to the script through the process environment, not the script contents", () => {
      expect(mockExecFile.mock.calls[0][2]).toEqual({
        env: { ...process.env, TEST_VARIABLE: 'test "value"' },
        maxBuffer: DEFAULT_MAX_BUFFER,
      });

      expect(mockWriteFile).toHaveBeenCalledWith(expect.any(String), script);
    });
  });
});
