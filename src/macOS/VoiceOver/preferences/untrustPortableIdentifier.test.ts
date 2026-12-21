import { execFileSync } from "node:child_process";
import { GUIDEPUP_IDENTIFIER } from "./constants";
import { join } from "node:path";
import { untrustPortableIdentifier } from "./untrustPortableIdentifier";

jest.mock("node:child_process", () => ({
  execFileSync: jest.fn(),
}));

const PLIST_BUDDY = "/usr/libexec/PlistBuddy";
const SETTING = ":SCRCUserDefaultsAlwaysUsePortableIDs";

const preferencesDirectoryDummy = "test-preferences-directory";
const localPlistDummy = join(
  preferencesDirectoryDummy,
  "com.apple.VoiceOver4.local.plist",
);

const printOutput = (entries: string[]) =>
  `Array {\n${entries.map((entry) => `    ${entry}\n`).join("")}}\n`;

/**
 * A fake PlistBuddy. `Print :SETTING` lists `listed` (what the parser sees),
 * `Print :SETTING:N` returns `stored[N]` (what is really there), and `Delete`
 * succeeds unless `deleteFails` is set.
 */
const fakePlistBuddy = ({
  listed,
  stored = listed,
  deleteFails = false,
}: {
  listed: string[];
  stored?: string[];
  deleteFails?: boolean;
}) => {
  jest.mocked(execFileSync).mockImplementation((_file, args) => {
    const command = (args as string[])[1];

    if (command === `Print ${SETTING}`) {
      return printOutput(listed);
    }

    const entry = command.match(/^Print .*:(\d+)$/);

    if (entry) {
      const value = stored[Number(entry[1])];

      if (value === undefined) {
        throw new Error("Does Not Exist");
      }

      return `${value}\n`;
    }

    if (command.startsWith("Delete ") && deleteFails) {
      throw new Error("test-error");
    }

    return "";
  });
};

const deleteCommands = () =>
  jest
    .mocked(execFileSync)
    .mock.calls.map(([, args]) => (args as string[])[1])
    .filter((command) => command.startsWith("Delete "));

describe("untrustPortableIdentifier", () => {
  let result: boolean;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("when the Guidepup identifier is trusted", () => {
    beforeEach(() => {
      fakePlistBuddy({
        listed: ["Existing.Identifier", GUIDEPUP_IDENTIFIER, "Another.Identifier"],
      });

      result = untrustPortableIdentifier(preferencesDirectoryDummy);
    });

    it("should read the portable identifier setting", () => {
      expect(execFileSync).toHaveBeenNthCalledWith(
        1,
        PLIST_BUDDY,
        ["-c", `Print ${SETTING}`, localPlistDummy],
        {
          encoding: "utf-8",
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
    });

    it("should check the entry before deleting it", () => {
      expect(execFileSync).toHaveBeenNthCalledWith(
        2,
        PLIST_BUDDY,
        ["-c", `Print ${SETTING}:1`, localPlistDummy],
        {
          encoding: "utf-8",
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
    });

    it("should delete only the Guidepup identifier", () => {
      expect(execFileSync).toHaveBeenCalledTimes(3);
      expect(execFileSync).toHaveBeenNthCalledWith(
        3,
        PLIST_BUDDY,
        ["-c", `Delete ${SETTING}:1`, localPlistDummy],
        { stdio: "ignore" },
      );
    });

    it("should report that the preferences changed", () => {
      expect(result).toBe(true);
    });
  });

  describe("when the Guidepup identifier is trusted more than once", () => {
    beforeEach(() => {
      fakePlistBuddy({
        listed: [GUIDEPUP_IDENTIFIER, "Existing.Identifier", GUIDEPUP_IDENTIFIER],
      });

      result = untrustPortableIdentifier(preferencesDirectoryDummy);
    });

    it("should delete every entry, last first so the indexes stay valid", () => {
      expect(deleteCommands()).toEqual([
        `Delete ${SETTING}:2`,
        `Delete ${SETTING}:0`,
      ]);
    });
  });

  describe("when the parsed index does not hold the Guidepup identifier", () => {
    beforeEach(() => {
      // For example, a non-string entry printed over several lines shifts the
      // parsed indexes.
      fakePlistBuddy({
        listed: ["Existing.Identifier", GUIDEPUP_IDENTIFIER],
        stored: ["Existing.Identifier", "Users.Own.Identifier"],
      });

      result = untrustPortableIdentifier(preferencesDirectoryDummy);
    });

    it("should not delete the entry", () => {
      expect(deleteCommands()).toEqual([]);
      expect(result).toBe(false);
    });
  });

  describe("when the entry cannot be read before deleting", () => {
    beforeEach(() => {
      fakePlistBuddy({
        listed: ["Existing.Identifier", GUIDEPUP_IDENTIFIER],
        stored: ["Existing.Identifier"],
      });

      result = untrustPortableIdentifier(preferencesDirectoryDummy);
    });

    it("should not delete the entry", () => {
      expect(deleteCommands()).toEqual([]);
      expect(result).toBe(false);
    });
  });

  describe("when the Guidepup identifier is not trusted", () => {
    beforeEach(() => {
      fakePlistBuddy({ listed: ["Existing.Identifier"] });

      result = untrustPortableIdentifier(preferencesDirectoryDummy);
    });

    it("should not change the preferences", () => {
      expect(execFileSync).toHaveBeenCalledTimes(1);
      expect(result).toBe(false);
    });
  });

  describe("when the portable identifier setting cannot be read", () => {
    beforeEach(() => {
      jest.mocked(execFileSync).mockImplementation(() => {
        throw new Error("Does Not Exist");
      });
    });

    it("should not throw and should report no change", () => {
      expect(untrustPortableIdentifier(preferencesDirectoryDummy)).toBe(false);
    });
  });

  describe("when deleting the identifier fails", () => {
    beforeEach(() => {
      fakePlistBuddy({
        listed: ["Existing.Identifier", GUIDEPUP_IDENTIFIER],
        deleteFails: true,
      });
    });

    it("should not throw and should report no change", () => {
      expect(untrustPortableIdentifier(preferencesDirectoryDummy)).toBe(false);
    });
  });
});
