import { lstatSync, readlinkSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { PREFERENCES_PATH } from "./constants";
import { removePortableSymlinks } from "./removePortableSymlinks";

jest.mock("node:fs", () => ({
  lstatSync: jest.fn(),
  readlinkSync: jest.fn(),
  unlinkSync: jest.fn(),
}));

const preferencesDirectoryDummy = "test-preferences-directory";

const symlinkPaths = [
  "com.apple.VoiceOver4.portable.scrd",
  "com.apple.VoiceOver4.portable.scrd.vou",
  "com.apple.VoiceOver4.portable.scro",
  "com.apple.VoiceOver4.portable.scui",
].map((file) => join(preferencesDirectoryDummy, file));

const symlinkStats = { isSymbolicLink: () => true } as ReturnType<
  typeof lstatSync
>;
const fileStats = { isSymbolicLink: () => false } as ReturnType<
  typeof lstatSync
>;

describe("removePortableSymlinks", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("when the Guidepup symlinks exist", () => {
    beforeEach(() => {
      jest.mocked(lstatSync).mockReturnValue(symlinkStats);
      jest.mocked(readlinkSync).mockReturnValue(PREFERENCES_PATH);

      removePortableSymlinks(preferencesDirectoryDummy);
    });

    it.each(symlinkPaths)("should remove %s", (symlinkPath) => {
      expect(unlinkSync).toHaveBeenCalledWith(symlinkPath);
    });

    it("should not remove anything else", () => {
      expect(unlinkSync).toHaveBeenCalledTimes(symlinkPaths.length);
    });
  });

  describe("when the portable preferences are symlinks to somewhere else", () => {
    it("should leave them in place", () => {
      jest.mocked(lstatSync).mockReturnValue(symlinkStats);
      jest.mocked(readlinkSync).mockReturnValue("/Volumes/Users/Own/Drive");

      removePortableSymlinks(preferencesDirectoryDummy);

      expect(unlinkSync).not.toHaveBeenCalled();
    });
  });

  describe("when the portable preferences are not symlinks", () => {
    it("should leave them in place", () => {
      jest.mocked(lstatSync).mockReturnValue(fileStats);

      removePortableSymlinks(preferencesDirectoryDummy);

      expect(readlinkSync).not.toHaveBeenCalled();
      expect(unlinkSync).not.toHaveBeenCalled();
    });
  });

  describe("when the portable preferences do not exist", () => {
    it("should not throw", () => {
      jest.mocked(lstatSync).mockImplementation(() => {
        throw new Error("ENOENT");
      });

      expect(() =>
        removePortableSymlinks(preferencesDirectoryDummy),
      ).not.toThrow();
      expect(unlinkSync).not.toHaveBeenCalled();
    });
  });

  describe("when removing a symlink fails", () => {
    it("should not throw and should still attempt the others", () => {
      jest.mocked(lstatSync).mockReturnValue(symlinkStats);
      jest.mocked(readlinkSync).mockReturnValue(PREFERENCES_PATH);
      jest.mocked(unlinkSync).mockImplementationOnce(() => {
        throw new Error("EPERM");
      });

      expect(() =>
        removePortableSymlinks(preferencesDirectoryDummy),
      ).not.toThrow();
      expect(unlinkSync).toHaveBeenCalledTimes(symlinkPaths.length);
    });
  });
});
