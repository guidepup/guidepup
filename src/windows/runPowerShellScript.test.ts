import { execFile } from "child_process";
import { runPowerShellScript } from "./runPowerShellScript";

jest.mock("child_process", () => ({
  execFile: jest.fn(),
}));

const mockScript = "Write-Output 'hello'";
const mockStdinEnd = jest.fn();

describe("runPowerShellScript", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    jest.mocked(execFile).mockImplementation(((
      _file: string,
      _args: string[],
      _options: unknown,
      callback: (error: Error | null, stdout: string) => void,
    ) => {
      callback(null, "  output\n");

      return { stdin: { end: mockStdinEnd } };
    }) as unknown as typeof execFile);
  });

  it("should run the script encoded, without a profile or interaction", async () => {
    await runPowerShellScript(mockScript);

    expect(execFile).toHaveBeenCalledWith(
      "powershell",
      [
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-EncodedCommand",
        Buffer.from(mockScript, "utf16le").toString("base64"),
      ],
      expect.objectContaining({ windowsHide: true }),
      expect.any(Function),
    );
  });

  it("should pass values to the script through the environment", async () => {
    await runPowerShellScript(mockScript, { TEST_KEY: "test-value" });

    expect(execFile).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Array),
      expect.objectContaining({
        env: expect.objectContaining({ TEST_KEY: "test-value" }),
      }),
      expect.any(Function),
    );
  });

  it("should close stdin and resolve with the trimmed output", async () => {
    const output = await runPowerShellScript(mockScript);

    expect(mockStdinEnd).toHaveBeenCalled();
    expect(output).toBe("output");
  });

  describe("when the process has no stdin", () => {
    beforeEach(() => {
      jest.mocked(execFile).mockImplementation(((
        _file: string,
        _args: string[],
        _options: unknown,
        callback: (error: Error | null, stdout: string) => void,
      ) => {
        callback(null, "");

        return {};
      }) as unknown as typeof execFile);
    });

    it("should still resolve", async () => {
      await expect(runPowerShellScript(mockScript)).resolves.toBe("");
    });
  });

  describe("when the script fails", () => {
    const mockError = new Error("test-error");

    beforeEach(() => {
      jest.mocked(execFile).mockImplementation(((
        _file: string,
        _args: string[],
        _options: unknown,
        callback: (error: Error | null, stdout: string) => void,
      ) => {
        callback(mockError, "");

        return { stdin: { end: mockStdinEnd } };
      }) as unknown as typeof execFile);
    });

    it("should reject with the error", async () => {
      await expect(runPowerShellScript(mockScript)).rejects.toBe(mockError);
    });
  });
});
