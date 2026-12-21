import { ERR_PREFIX_INVALID_MODIFIER } from "./errors";
import { Modifiers } from "./Modifiers";

const ALLOWED_MODIFIERS = new Set<unknown>(Object.values(Modifiers));

/**
 * Modifiers are written into the AppleScript source, so only the known
 * modifier names are allowed. A caller can reach this with any value, for
 * example through `screenReader.perform(command: unknown)` or from plain
 * JavaScript.
 */
const assertModifiers = (modifiers: unknown): void => {
  if (!Array.isArray(modifiers)) {
    throw new Error(`${ERR_PREFIX_INVALID_MODIFIER}${String(modifiers)}`);
  }

  for (const modifier of modifiers) {
    if (!ALLOWED_MODIFIERS.has(modifier)) {
      throw new Error(`${ERR_PREFIX_INVALID_MODIFIER}${String(modifier)}`);
    }
  }
};

export const withModifiers = (modifiers: Modifiers[], script: string) => {
  let commandString = "\n";

  assertModifiers(modifiers);

  if (!script) {
    return commandString;
  }

  const hasShift = !!modifiers.find((modifier) => modifier === Modifiers.Shift);
  const filteredModifiers = modifiers.filter(
    (modifier) => modifier !== Modifiers.Shift
  );

  if (hasShift) {
    commandString += `key down ${Modifiers.Shift}\n`;
  }

  commandString += `${script}${
    filteredModifiers.length
      ? ` using {${filteredModifiers
          .map((modifier) => `${modifier} down`)
          .join(", ")}}`
      : ""
  }\n`;

  if (hasShift) {
    commandString += `key up ${Modifiers.Shift}\n`;
  }

  return commandString;
};
