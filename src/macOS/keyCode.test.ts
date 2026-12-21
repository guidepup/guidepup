import { keyCode } from "./keyCode";
import { retryIfAppleEventTimeout } from "./retryIfAppleEventTimeout";
import { runAppleScript } from "./runAppleScript";
import { withModifiers } from "./withModifiers";

jest.mock("./retryIfAppleEventTimeout", () => ({
  retryIfAppleEventTimeout: jest.fn(),
}));
jest.mock("./runAppleScript", () => ({
  runAppleScript: jest.fn(),
}));
jest.mock("./withModifiers", () => ({
  withModifiers: jest.fn(),
}));

const mockScriptWithModifiers = "test-script-with-modifiers";

describe("keyCode", () => {
  beforeEach(() => {
    jest.clearAllMocks();

    jest.mocked(withModifiers).mockReturnValue(mockScriptWithModifiers);
  });

  describe.each`
    description                                                            | command                                                       | options      | expectedScript
    ${"without modifiers and without options"}                             | ${{ keyCode: 123456 }}                                        | ${undefined} | ${"key code 123456"}
    ${"without modifiers and with options"}                                | ${{ keyCode: 123456 }}                                        | ${{}}        | ${"key code 123456"}
    ${"with an array of key codes, without modifiers and without options"} | ${{ keyCode: [123456, 98765] }}                               | ${undefined} | ${"key code {123456, 98765}"}
    ${"with an array of key codes, without modifiers and with options"}    | ${{ keyCode: [123456, 98765] }}                               | ${{}}        | ${"key code {123456, 98765}"}
    ${"with modifiers and without options"}                                | ${{ keyCode: 123456, modifiers: ["test-modifier"] }}          | ${undefined} | ${"key code 123456"}
    ${"with modifiers and with options"}                                   | ${{ keyCode: 123456, modifiers: ["test-modifier"] }}          | ${{}}        | ${"key code 123456"}
    ${"with an array of key codes, with modifiers and without options"}    | ${{ keyCode: [123456, 98765], modifiers: ["test-modifier"] }} | ${undefined} | ${"key code {123456, 98765}"}
    ${"with an array of key codes, with modifiers and with options"}       | ${{ keyCode: [123456, 98765], modifiers: ["test-modifier"] }} | ${{}}        | ${"key code {123456, 98765}"}
  `("when called $description", ({ command, options, expectedScript }) => {
    beforeEach(async () => {
      await keyCode(command, options);
    });

    it("should augment the command with modifiers", () => {
      expect(withModifiers).toHaveBeenCalledWith(
        command.modifiers ?? [],
        expectedScript,
      );
    });

    it("should pass the keyCode script delegate and options to an runner that retries if an apple event timeout is thrown", () => {
      expect(retryIfAppleEventTimeout).toHaveBeenCalledWith(
        expect.any(Function),
        options,
      );
    });

    describe("when the retry runner invokes the delegate", () => {
      beforeEach(() => {
        const delegate = jest.mocked(retryIfAppleEventTimeout).mock.calls[0][0];

        delegate();
      });

      it("should construct a keyCode script executor", () => {
        expect(runAppleScript).toHaveBeenCalledWith(
          `tell application "System Events"\n${mockScriptWithModifiers}\nend tell`,
          options,
        );
      });
    });
  });

  describe.each`
    description                           | keyCodeValue
    ${"an AppleScript injection attempt"} | ${'0\ndo shell script "id"\n--'}
    ${"a numeric string"}                 | ${"36"}
    ${"a negative number"}                | ${-1}
    ${"a fraction"}                       | ${1.5}
    ${"NaN"}                              | ${NaN}
    ${"Infinity"}                         | ${Infinity}
    ${"BigInt"}                           | ${BigInt(1)}
    ${"an unsafe integer"}                | ${Number.MAX_SAFE_INTEGER + 1}
    ${"undefined"}                        | ${undefined}
    ${"an array with an invalid item"}    | ${[36, 'x"']}
  `("when called with $description as the key code", ({ keyCodeValue }) => {
    it("should reject without building or running a script", async () => {
      await expect(keyCode({ keyCode: keyCodeValue })).rejects.toThrow(
        "Invalid key code: ",
      );

      expect(withModifiers).not.toHaveBeenCalled();
      expect(retryIfAppleEventTimeout).not.toHaveBeenCalled();
    });
  });
});
