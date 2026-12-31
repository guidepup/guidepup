import { ERR_ORCA_FAILED_TO_GET_SETTINGS } from "../../errors";
import { execFileSync } from "node:child_process";
import { ORCA_GUIDEPUP_DCONF_PATH_PREFIX } from "./constants";

const ESCAPES: Record<string, string> = {
  a: "\x07",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
  v: "\v",
};

// Reverse the escaping GLib applies when printing a string.
const unescapeGVariantString = (value: string): string =>
  value.replace(/\\(u[\da-fA-F]{4}|U[\da-fA-F]{8}|.)/g, (_, escape: string) =>
    escape.length > 1
      ? String.fromCodePoint(Number.parseInt(escape.slice(1), 16))
      : (ESCAPES[escape] ?? escape),
  );

// Split on top-level commas, skipping those inside strings or nested values.
const splitGVariantItems = (contents: string): string[] => {
  const items: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;

  for (let i = 0; i < contents.length; i++) {
    const char = contents[i];

    if (quote) {
      if (char === "\\") {
        i++;
      } else if (char === quote) {
        quote = "";
      }
    } else if (char === "'" || char === '"') {
      quote = char;
    } else if (char === "[" || char === "{" || char === "(") {
      depth++;
    } else if (char === "]" || char === "}" || char === ")") {
      depth--;
    } else if (char === "," && depth === 0) {
      items.push(contents.slice(start, i));
      start = i + 1;
    }
  }

  items.push(contents.slice(start));

  return items;
};

const parseGVariant = (value: string): unknown => {
  const trimmed = value.trim();

  if (trimmed === "true") {
    return true;
  }

  if (trimmed === "false") {
    return false;
  }

  // GLib quotes a string with double quotes when it contains a single quote.
  if (
    trimmed.length > 1 &&
    (trimmed[0] === "'" || trimmed[0] === '"') &&
    trimmed.endsWith(trimmed[0])
  ) {
    return unescapeGVariantString(trimmed.slice(1, -1));
  }

  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const contents = trimmed.slice(1, -1).trim();

    if (!contents) {
      return [];
    }

    return splitGVariantItems(contents).map(parseGVariant);
  }

  if (/^-?\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }

  if (/^-?\d+\.\d+$/.test(trimmed)) {
    return Number.parseFloat(trimmed);
  }

  return trimmed;
};

export const getSettings = (): Record<string, unknown> => {
  let output: string;

  try {
    output = execFileSync("dconf", ["dump", ORCA_GUIDEPUP_DCONF_PATH_PREFIX], {
      encoding: "utf8",
    });
  } catch (cause) {
    throw new Error(ERR_ORCA_FAILED_TO_GET_SETTINGS, { cause });
  }

  const settings: Record<string, unknown> = {};

  let sectionPath = "";

  for (const line of output.split("\n")) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      sectionPath = trimmed.slice(1, -1);

      continue;
    }

    const separator = trimmed.indexOf("=");

    if (separator === -1 || !sectionPath) {
      continue;
    }

    const key = trimmed.slice(0, separator);
    const value = trimmed.slice(separator + 1);

    settings[`${sectionPath}/${key}`] = parseGVariant(value);
  }

  return settings;
};
