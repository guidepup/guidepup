import { Modifiers } from "./Modifiers";
import { withModifiers } from "./withModifiers";

const script = "test-script";

describe("withModifiers", () => {
  let modifiers;

  describe("when no modifiers are provided", () => {
    beforeEach(() => {
      modifiers = [];
    });

    it("should start with a newline to ensure the modifications don't invalidate additional script wrappers", () => {
      expect(withModifiers(modifiers, script).startsWith("\n")).toBeTruthy();
    });

    it("should end with a newline to ensure the modifications don't invalidate additional script wrappers", () => {
      expect(withModifiers(modifiers, script).endsWith("\n")).toBeTruthy();
    });


    it("should not wrap the script string in any key down/up statements", () => {
      expect(withModifiers(modifiers, script)).toEqual(
        `\n${script}\n`
      );
    });

    it("should handle an empty string script", () => {
      expect(withModifiers(modifiers, "")).toEqual(
        `\n`
      );
    });
  });

  describe("when just non-shift modifiers are provided", () => {
    beforeEach(() => {
      modifiers = [Modifiers.Command, Modifiers.Option];
    });

    it("should start with a newline to ensure the modifications don't invalidate additional script wrappers", () => {
      expect(withModifiers(modifiers, script).startsWith("\n")).toBeTruthy();
    });

    it("should end with a newline to ensure the modifications don't invalidate additional script wrappers", () => {
      expect(withModifiers(modifiers, script).endsWith("\n")).toBeTruthy();
    });


    it("should wrap the script string with key down/up statements", () => {
      expect(withModifiers(modifiers, script)).toEqual(
        `\n${script} using {command down, option down}\n`
      );
    });

    it("should handle an empty string script", () => {
      expect(withModifiers(modifiers, "")).toEqual(
        `\n`
      );
    });
  });

  describe("when just shift modifiers are provided", () => {
    beforeEach(() => {
      modifiers = [Modifiers.Shift];
    });

    it("should start with a newline to ensure the modifications don't invalidate additional script wrappers", () => {
      expect(withModifiers(modifiers, script).startsWith("\n")).toBeTruthy();
    });

    it("should end with a newline to ensure the modifications don't invalidate additional script wrappers", () => {
      expect(withModifiers(modifiers, script).endsWith("\n")).toBeTruthy();
    });

    it("should wrap the script string with key down/up statements", () => {
      expect(withModifiers(modifiers, script)).toEqual(
        `\nkey down shift\n${script}\nkey up shift\n`
      );
    });

    it("should handle an empty string script", () => {
      expect(withModifiers(modifiers, "")).toEqual(`\n`);
    });
  });

  describe("when just shift and other modifiers are provided", () => {
    beforeEach(() => {
      modifiers = [Modifiers.Shift, Modifiers.Command, Modifiers.Option];
    });

    it("should start with a newline to ensure the modifications don't invalidate additional script wrappers", () => {
      expect(withModifiers(modifiers, script).startsWith("\n")).toBeTruthy();
    });

    it("should end with a newline to ensure the modifications don't invalidate additional script wrappers", () => {
      expect(withModifiers(modifiers, script).endsWith("\n")).toBeTruthy();
    });

    it("should wrap the script string with key down/up statements", () => {
      expect(withModifiers(modifiers, script)).toEqual(
        `\nkey down shift\n${script} using {command down, option down}\nkey up shift\n`
      );
    });

    it("should handle an empty string script", () => {
      expect(withModifiers(modifiers, "")).toEqual(`\n`);
    });
  });

  describe("when a modifier is not a known modifier", () => {
    it.each`
      description                       | modifier
      ${"an unknown name"}              | ${"test-modifier"}
      ${"AppleScript source"}           | ${'command down}\ndo shell script "id"\nkeystroke "x" using {command'}
      ${"a number"}                     | ${1}
      ${"undefined"}                    | ${undefined}
    `("should throw for $description without building a script", ({ modifier }) => {
      expect(() => withModifiers([Modifiers.Command, modifier], script)).toThrow(
        `Invalid modifier: ${String(modifier)}`
      );
    });

    it("should throw for an empty string script too", () => {
      expect(() => withModifiers(["test-modifier" as Modifiers], "")).toThrow(
        "Invalid modifier: test-modifier"
      );
    });
  });

  describe("when modifiers is not an array", () => {
    it("should throw", () => {
      expect(() =>
        withModifiers("command" as unknown as Modifiers[], script)
      ).toThrow("Invalid modifier: command");
    });
  });
});
