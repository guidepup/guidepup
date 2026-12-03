import { ERR_LAUNCH, ERR_LAUNCH_WINDOW_TIMEOUT, ERR_QUIT } from "./errors";
import { execFile, spawn } from "child_process";
import { EventEmitter } from "events";
import { focus } from "./focus";
import { launch } from "./launch";

jest.mock("child_process", () => ({
  execFile: jest.fn(),
  spawn: jest.fn(),
}));

jest.mock("./focus", () => ({
  focus: jest.fn(),
}));

const mockProcessId = 4321;
const mockExecutable = "test-executable.exe";

let mockChild: EventEmitter & { pid: number };

describe("launch", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mockChild = Object.assign(new EventEmitter(), { pid: mockProcessId });

    jest.mocked(spawn).mockReturnValue(mockChild as never);
    jest.mocked(focus).mockResolvedValue();
    jest
      .mocked(execFile)
      .mockImplementation(((
        _file: string,
        _args: string[],
        callback: (error: Error | null) => void,
      ) => callback(null)) as unknown as typeof execFile);
  });

  it("should spawn the executable with the arguments, directory and environment", async () => {
    await launch(mockExecutable, {
      args: ["--flag"],
      cwd: "test-cwd",
      env: { TEST_KEY: "test-value" },
      windowTitle: "test-title",
    });

    expect(spawn).toHaveBeenCalledWith(mockExecutable, ["--flag"], {
      cwd: "test-cwd",
      env: expect.objectContaining({ TEST_KEY: "test-value" }),
      stdio: "ignore",
    });
  });

  it("should default to no arguments or options", async () => {
    await launch(mockExecutable);

    expect(spawn).toHaveBeenCalledWith(
      mockExecutable,
      [],
      expect.objectContaining({ stdio: "ignore" }),
    );
  });

  it("should focus the window by title when one is provided", async () => {
    await launch(mockExecutable, { windowTitle: "test-title" });

    expect(focus).toHaveBeenCalledWith({ windowTitle: "test-title" });
  });

  it("should focus the window by process id when no title is provided", async () => {
    await launch(mockExecutable);

    expect(focus).toHaveBeenCalledWith({ processId: mockProcessId });
  });

  it("should keep polling until the window appears", async () => {
    jest
      .mocked(focus)
      .mockRejectedValueOnce(new Error("not found"))
      .mockResolvedValueOnce();

    await launch(mockExecutable, { windowTitle: "test-title" });

    expect(focus).toHaveBeenCalledTimes(2);
  });

  it("should return the process id", async () => {
    const application = await launch(mockExecutable);

    expect(application.processId).toBe(mockProcessId);
  });

  describe("application.focus", () => {
    it("should focus the window again", async () => {
      const application = await launch(mockExecutable, {
        windowTitle: "test-title",
      });

      jest.mocked(focus).mockClear();

      await application.focus();

      expect(focus).toHaveBeenCalledWith({ windowTitle: "test-title" });
    });
  });

  describe("application.quit", () => {
    it("should kill the process tree", async () => {
      const application = await launch(mockExecutable);

      await application.quit();

      expect(execFile).toHaveBeenCalledWith(
        "taskkill",
        ["/pid", String(mockProcessId), "/t", "/f"],
        expect.any(Function),
      );
    });

    it("should throw a wrapped error when killing fails", async () => {
      const application = await launch(mockExecutable);
      const mockError = new Error("test-error");

      jest
        .mocked(execFile)
        .mockImplementation(((
          _file: string,
          _args: string[],
          callback: (error: Error | null) => void,
        ) => callback(mockError)) as unknown as typeof execFile);

      await expect(application.quit()).rejects.toMatchObject({
        message: ERR_QUIT,
        cause: mockError,
      });
    });
  });

  describe("when the window never appears", () => {
    beforeEach(() => {
      jest.mocked(focus).mockRejectedValue(new Error("not found"));
    });

    it("should time out, and quit the process", async () => {
      await expect(
        launch(mockExecutable, { windowTitle: "test-title", timeout: 50 }),
      ).rejects.toThrow(ERR_LAUNCH_WINDOW_TIMEOUT);

      expect(execFile).toHaveBeenCalledWith(
        "taskkill",
        expect.any(Array),
        expect.any(Function),
      );
    });

    it("should still throw the timeout when quitting also fails", async () => {
      jest
        .mocked(execFile)
        .mockImplementation(((
          _file: string,
          _args: string[],
          callback: (error: Error | null) => void,
        ) => callback(new Error("taskkill failed"))) as unknown as typeof execFile);

      await expect(
        launch(mockExecutable, { windowTitle: "test-title", timeout: 50 }),
      ).rejects.toThrow(ERR_LAUNCH_WINDOW_TIMEOUT);
    });
  });

  describe("when the executable cannot be started", () => {
    beforeEach(() => {
      jest.mocked(focus).mockImplementation(async () => {
        mockChild.emit("error", new Error("ENOENT"));

        throw new Error("not found");
      });
    });

    it("should fail fast with a wrapped error instead of waiting for the timeout", async () => {
      await expect(
        launch(mockExecutable, { windowTitle: "test-title", timeout: 60000 }),
      ).rejects.toMatchObject({ message: ERR_LAUNCH });
    });
  });

  describe("when the error event is emitted before polling", () => {
    it("should not try to focus", async () => {
      jest.mocked(spawn).mockImplementation((() => {
        queueMicrotask(() => mockChild.emit("error", new Error("ENOENT")));

        return mockChild;
      }) as never);
      jest.mocked(focus).mockImplementation(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      await expect(
        launch(mockExecutable, { windowTitle: "test-title" }),
      ).rejects.toMatchObject({ message: ERR_LAUNCH });
    });
  });
});
