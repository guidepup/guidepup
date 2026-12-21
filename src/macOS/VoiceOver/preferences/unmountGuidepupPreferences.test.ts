import { detachPortablePreferences } from "./detachPortablePreferences";
import { getPreferencesDirectory } from "./getPreferencesDirectory";
import { removePortableSymlinks } from "./removePortableSymlinks";
import { resolveCachePath } from "../../../resolveCachePath";
import { resolveDmgPath } from "./resolveDmgPath";
import { restartPreferencesDaemon } from "./restartPreferencesDaemon";
import { unmountGuidepupPreferences } from "./unmountGuidepupPreferences";
import { untrustPortableIdentifier } from "./untrustPortableIdentifier";

jest.mock("./detachPortablePreferences", () => ({
  detachPortablePreferences: jest.fn(),
}));
jest.mock("./getPreferencesDirectory", () => ({
  getPreferencesDirectory: jest.fn(),
}));
jest.mock("./removePortableSymlinks", () => ({
  removePortableSymlinks: jest.fn(),
}));
jest.mock("../../../resolveCachePath", () => ({
  resolveCachePath: jest.fn(),
}));
jest.mock("./resolveDmgPath", () => ({
  resolveDmgPath: jest.fn(),
}));
jest.mock("./restartPreferencesDaemon", () => ({
  restartPreferencesDaemon: jest.fn(),
}));
jest.mock("./untrustPortableIdentifier", () => ({
  untrustPortableIdentifier: jest.fn(),
}));

const cachePathDummy = "test-cache-path";
const dmgPathDummy = "test-dmg-path";
const preferencesDirectoryDummy = "test-preferences-directory";

describe("unmountGuidepupPreferences", () => {
  beforeEach(() => {
    jest.resetAllMocks();

    jest.mocked(resolveCachePath).mockReturnValue(cachePathDummy);
    jest.mocked(resolveDmgPath).mockReturnValue(dmgPathDummy);
    jest
      .mocked(getPreferencesDirectory)
      .mockReturnValue(preferencesDirectoryDummy);
    jest.mocked(untrustPortableIdentifier).mockReturnValue(true);
  });

  describe("when called", () => {
    beforeEach(() => {
      unmountGuidepupPreferences();
    });

    it("should resolve the cache path", () => {
      expect(resolveCachePath).toHaveBeenCalled();
    });

    it("should resolve the dmg path", () => {
      expect(resolveDmgPath).toHaveBeenCalledWith(cachePathDummy);
    });

    it("should detach portable preferences", () => {
      expect(detachPortablePreferences).toHaveBeenCalledWith(dmgPathDummy);
    });

    it("should remove the portable preference symlinks after detaching", () => {
      expect(removePortableSymlinks).toHaveBeenCalledWith(
        preferencesDirectoryDummy,
      );
      expect(
        jest.mocked(detachPortablePreferences).mock.invocationCallOrder[0],
      ).toBeLessThan(
        jest.mocked(removePortableSymlinks).mock.invocationCallOrder[0],
      );
    });

    it("should stop trusting the Guidepup portable identifier", () => {
      expect(untrustPortableIdentifier).toHaveBeenCalledWith(
        preferencesDirectoryDummy,
      );
    });

    it("should restart the preferences daemon so the identifier is not written back", () => {
      expect(restartPreferencesDaemon).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the Guidepup portable identifier was not trusted", () => {
    beforeEach(() => {
      jest.mocked(untrustPortableIdentifier).mockReturnValue(false);

      unmountGuidepupPreferences();
    });

    it("should not restart the preferences daemon", () => {
      expect(restartPreferencesDaemon).not.toHaveBeenCalled();
    });
  });

  describe("when the preferences DMG cannot be resolved", () => {
    const errorDummy = new Error("test-error");

    beforeEach(() => {
      jest.mocked(resolveDmgPath).mockImplementation(() => {
        throw errorDummy;
      });
    });

    it("should still remove the symlinks and trust, then rethrow", () => {
      expect(() => unmountGuidepupPreferences()).toThrow(errorDummy);

      expect(removePortableSymlinks).toHaveBeenCalledWith(
        preferencesDirectoryDummy,
      );
      expect(untrustPortableIdentifier).toHaveBeenCalledWith(
        preferencesDirectoryDummy,
      );
    });
  });

  describe("when removing the symlinks or trust fails", () => {
    beforeEach(() => {
      jest.mocked(removePortableSymlinks).mockImplementation(() => {
        throw new Error("test-error");
      });
    });

    it("should not throw", () => {
      expect(() => unmountGuidepupPreferences()).not.toThrow();
      expect(detachPortablePreferences).toHaveBeenCalledWith(dmgPathDummy);
    });
  });
});
