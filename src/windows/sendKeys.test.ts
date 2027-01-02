import { ERR_SEND_KEYS } from "./errors";
import { Modifiers } from "./Modifiers";
import { runVbsScript } from "./runVbsScript";
import { sendKeys } from "./sendKeys";

jest.mock("./runVbsScript", () => ({
  runVbsScript: jest.fn(),
}));

const expectedScript = `set WshShell = CreateObject("WScript.Shell")\nWshShell.SendKeys WshShell.Environment("PROCESS").Item("GUIDEPUP_SEND_KEYS")`;

describe("sendKeys", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("when a keystroke command without modifiers is provided", () => {
    const mockCommand = { characters: "test-characters" };

    beforeEach(async () => {
      await sendKeys(mockCommand);
    });

    it("should run a vbs script to send the keys", () => {
      expect(runVbsScript).toHaveBeenCalledWith(expectedScript, {
        GUIDEPUP_SEND_KEYS: `${mockCommand.characters}`,
      });
    });
  });

  describe("when a keystroke command with modifiers is provided", () => {
    const mockCommand = {
      characters: "test-characters",
      modifiers: [Modifiers.Alt],
    };

    beforeEach(async () => {
      await sendKeys(mockCommand);
    });

    it("should run a vbs script to send the keys", () => {
      expect(runVbsScript).toHaveBeenCalledWith(expectedScript, {
        GUIDEPUP_SEND_KEYS: `${mockCommand.modifiers[0].symbol}${mockCommand.characters}`,
      });
    });
  });

  describe("when a keystroke command with multiple modifiers is provided", () => {
    const mockCommand = {
      characters: "test-characters",
      modifiers: [Modifiers.Control, Modifiers.Alt],
    };

    beforeEach(async () => {
      await sendKeys(mockCommand);
    });

    it("should join modifier symbols without a separator", () => {
      expect(runVbsScript).toHaveBeenCalledWith(expectedScript, {
        GUIDEPUP_SEND_KEYS: `${mockCommand.modifiers[0].symbol}${mockCommand.modifiers[1].symbol}${mockCommand.characters}`,
      });
    });
  });

  describe("when a keystroke command contains characters with special meaning", () => {
    it.each`
      description                       | characters                | expectedKeys
      ${"SendKeys modifier characters"} | ${"50% + 2^3 ~"}          | ${"50{%} {+} 2{^}3 {~}"}
      ${"SendKeys grouping characters"} | ${"(a) {b} [c]"}          | ${"{(}a{)} {{}b{}} {[}c{]}"}
      ${"a SendKeys key name"}          | ${"{ENTER}"}              | ${"{{}ENTER{}}"}
      ${"a new line"}                   | ${"a\r\nb\nc"}            | ${"a{ENTER}b{ENTER}c"}
      ${"a tab"}                        | ${"a\tb"}                 | ${"a{TAB}b"}
      ${"a VBScript string delimiter"}  | ${'" & WScript.Quit & "'} | ${'" & WScript.Quit & "'}
    `(
      "should send $description as literal text, outside of the script",
      async ({ characters, expectedKeys }) => {
        await sendKeys({ characters });

        expect(runVbsScript).toHaveBeenCalledWith(expectedScript, {
          GUIDEPUP_SEND_KEYS: expectedKeys,
        });
      },
    );

    it("should never interpolate the characters into the script", async () => {
      await sendKeys({
        characters: 'x"\nCreateObject("WScript.Shell").Run "calc',
      });

      expect(jest.mocked(runVbsScript).mock.calls[0][0]).toEqual(
        expectedScript,
      );
    });
  });

  describe("when there are no keys to send", () => {
    it.each(["", "\r"])(
      "should not run a script for %j",
      async (characters) => {
        await sendKeys({ characters });

        expect(runVbsScript).not.toHaveBeenCalled();
      },
    );
  });

  describe("when running the vbs script throws an error", () => {
    const mockCommand = { characters: "test-characters" };
    const mockError = new Error("test-error");

    beforeEach(() => {
      jest.mocked(runVbsScript).mockRejectedValue(mockError);
    });

    it("should throw a wrapped error", async () => {
      let error;

      try {
        await sendKeys(mockCommand);
      } catch (e) {
        error = e;
      }
      expect(error).toMatchObject({ message: ERR_SEND_KEYS, cause: mockError });
    });
  });
});
