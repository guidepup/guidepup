import { escapeAppleScriptString } from "./escapeAppleScriptString";

describe("escapeAppleScriptString", () => {
  it.each`
    description                        | value                               | expected
    ${"plain text"}                    | ${"Safari"}                         | ${"Safari"}
    ${"an empty string"}               | ${""}                               | ${""}
    ${"a double quote"}                | ${'say "hi"'}                       | ${'say \\"hi\\"'}
    ${"a backslash"}                   | ${"C:\\temp"}                       | ${"C:\\\\temp"}
    ${"a backslash before a quote"}    | ${'\\"'}                            | ${'\\\\\\"'}
    ${"new lines, which are literal"}  | ${"line one\nline two"}             | ${"line one\nline two"}
    ${"an attempt to append a script"} | ${'"\ndo shell script "id"\nsay "'} | ${'\\"\ndo shell script \\"id\\"\nsay \\"'}
  `("should escape $description", ({ value, expected }) => {
    expect(escapeAppleScriptString(value)).toEqual(expected);
  });

  it("should never leave an unescaped double quote", () => {
    const escaped = escapeAppleScriptString('a"b\\"c\\\\"d');

    // Every double quote must be preceded by an odd number of backslashes.
    for (const match of escaped.matchAll(/(\\*)"/g)) {
      expect(match[1].length % 2).toEqual(1);
    }
  });

  it("should coerce non-string values", () => {
    expect(escapeAppleScriptString(123 as unknown as string)).toEqual("123");
  });
});
