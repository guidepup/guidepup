import { resolveSystem32Path } from "./resolveSystem32Path";

describe("resolveSystem32Path", () => {
  const originalSystemRoot = process.env.SystemRoot;
  const originalWindir = process.env.windir;

  const restore = (name: string, value: string | undefined) => {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  };

  afterEach(() => {
    restore("SystemRoot", originalSystemRoot);
    restore("windir", originalWindir);
  });

  it("should resolve from SystemRoot", () => {
    process.env.SystemRoot = "D:\\WinNT";
    process.env.windir = "E:\\Other";

    expect(resolveSystem32Path("reg.exe")).toEqual(
      "D:\\WinNT\\System32\\reg.exe",
    );
  });

  it("should fall back to windir when SystemRoot is not set", () => {
    delete process.env.SystemRoot;
    process.env.windir = "E:\\Other";

    expect(resolveSystem32Path("reg.exe")).toEqual(
      "E:\\Other\\System32\\reg.exe",
    );
  });

  it("should fall back to windir when SystemRoot is empty", () => {
    process.env.SystemRoot = "";
    process.env.windir = "E:\\Other";

    expect(resolveSystem32Path("cscript.exe")).toEqual(
      "E:\\Other\\System32\\cscript.exe",
    );
  });

  it("should fall back to C:\\Windows when neither is set", () => {
    delete process.env.SystemRoot;
    delete process.env.windir;

    expect(resolveSystem32Path("cscript.exe")).toEqual(
      "C:\\Windows\\System32\\cscript.exe",
    );
  });
});
