import { attachPortablePreferences } from "./attachPortablePreferences";
import { createPortableSymlinks } from "./createPortableSymlinks";
import { detachPortablePreferences } from "./detachPortablePreferences";
import { ensureLocalPreferencesExist } from "./ensureLocalPreferencesExist";
import { getPreferencesDirectory } from "./getPreferencesDirectory";
import { mountGuidepupPreferences } from "./mountGuidepupPreferences";
import { resolveCachePath } from "../../../resolveCachePath";
import { resolveDmgPath } from "./resolveDmgPath";
import { restartPreferencesDaemon } from "./restartPreferencesDaemon";
import { setPreferences } from "./setPreferences";
import { trustPortableIdentifier } from "./trustPortableIdentifier";

jest.mock("./attachPortablePreferences", () => ({
  attachPortablePreferences: jest.fn(),
}));

jest.mock("./createPortableSymlinks", () => ({
  createPortableSymlinks: jest.fn(),
}));

jest.mock("./detachPortablePreferences", () => ({
  detachPortablePreferences: jest.fn(),
}));

jest.mock("./ensureLocalPreferencesExist", () => ({
  ensureLocalPreferencesExist: jest.fn(),
}));

jest.mock("./getPreferencesDirectory", () => ({
  getPreferencesDirectory: jest.fn(),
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

jest.mock("./setPreferences", () => ({
  setPreferences: jest.fn(),
}));

jest.mock("./trustPortableIdentifier", () => ({
  trustPortableIdentifier: jest.fn(),
}));

const cachePathDummy = "test-cache-path";
const preferencesDirectoryDummy = "test-preferences-directory";
const dmgPathDummy = "test-dmg-path";
const settingsDummy = { "test-setting": "test-value" };

describe("mountGuidepupPreferences", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    jest.mocked(resolveCachePath).mockReturnValue(cachePathDummy);
    jest
      .mocked(getPreferencesDirectory)
      .mockReturnValue(preferencesDirectoryDummy);
    jest.mocked(resolveDmgPath).mockReturnValue(dmgPathDummy);
  });

  describe("when called", () => {
    beforeEach(() => {
      mountGuidepupPreferences();
    });

    it("should resolve the cache path", () => {
      expect(resolveCachePath).toHaveBeenCalled();
    });

    it("should get the preferences directory", () => {
      expect(getPreferencesDirectory).toHaveBeenCalled();
    });

    it("should ensure local preferences exist", () => {
      expect(ensureLocalPreferencesExist).toHaveBeenCalledWith(
        preferencesDirectoryDummy,
      );
    });

    it("should resolve the dmg path", () => {
      expect(resolveDmgPath).toHaveBeenCalledWith(cachePathDummy);
    });

    it("should detach existing portable preferences", () => {
      expect(detachPortablePreferences).toHaveBeenCalledWith(dmgPathDummy);
    });

    it("should attach portable preferences", () => {
      expect(attachPortablePreferences).toHaveBeenCalledWith(dmgPathDummy);
    });

    it("should trust the portable identifier", () => {
      expect(trustPortableIdentifier).toHaveBeenCalledWith(
        preferencesDirectoryDummy,
      );
    });

    it("should create portable symlinks", () => {
      expect(createPortableSymlinks).toHaveBeenCalledWith(
        preferencesDirectoryDummy,
      );
    });

    it("should restart the preferences daemon", () => {
      expect(restartPreferencesDaemon).toHaveBeenCalled();
    });

    it("should not set any preferences", () => {
      expect(setPreferences).not.toHaveBeenCalled();
    });

    it("should attach portable preferences only once", () => {
      expect(attachPortablePreferences).toHaveBeenCalledTimes(1);
    });
  });

  describe("when called with settings", () => {
    let steps: string[];

    beforeEach(() => {
      steps = [];

      jest.mocked(attachPortablePreferences).mockImplementation(() => {
        steps.push("attach");
      });
      jest
        .mocked(detachPortablePreferences)
        .mockImplementation((_, { keepShadow = false } = {}) => {
          steps.push(keepShadow ? "detach and keep shadow" : "detach");
        });
      jest.mocked(setPreferences).mockImplementation(() => {
        steps.push("set preferences");
      });
      jest.mocked(trustPortableIdentifier).mockImplementation(() => {
        steps.push("trust");
      });
      jest.mocked(restartPreferencesDaemon).mockImplementation(() => {
        steps.push("restart daemon");
      });

      mountGuidepupPreferences(settingsDummy);
    });

    it("should set the preferences", () => {
      expect(setPreferences).toHaveBeenCalledWith(settingsDummy);
    });

    it("should attach the image again with the new preferences before using it", () => {
      expect(steps).toEqual([
        "detach",
        "attach",
        "set preferences",
        "detach and keep shadow",
        "attach",
        "trust",
        "restart daemon",
        "restart daemon",
      ]);
    });
  });
});
