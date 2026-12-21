/**
 * Escape a value so that it can be placed between double quotes in an
 * AppleScript string literal without being able to terminate the literal.
 *
 * AppleScript string literals only treat the backslash and the double quote
 * specially, so caller provided values (text to type, application names,
 * etc.) must have both escaped before being interpolated into a script.
 * Otherwise a value containing a `"` could close the string and append
 * arbitrary AppleScript, such as `do shell script`.
 */
export function escapeAppleScriptString(value: string): string {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
