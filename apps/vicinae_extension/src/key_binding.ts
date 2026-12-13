import type { Keyboard, KeyEquivalent, KeyModifier } from "@vicinae/api";

export type KeyBinding =
  | { kind: "search"; char: string }
  | { kind: "shortcut"; shortcut: Keyboard.Shortcut };

const MODIFIER_ALIASES: Record<string, KeyModifier> = {
  ctrl: "ctrl",
  control: "ctrl",
  alt: "opt",
  option: "opt",
  opt: "opt",
  shift: "shift",
  cmd: "cmd",
  command: "cmd",
  meta: "cmd",
  super: "cmd",
  win: "cmd",
  windows: "cmd",
};

const NAMED_KEYS: Record<string, KeyEquivalent> = {
  tab: "tab",
  arrowup: "arrowUp",
  arrowdown: "arrowDown",
  arrowleft: "arrowLeft",
  arrowright: "arrowRight",
  up: "arrowUp",
  down: "arrowDown",
  left: "arrowLeft",
  right: "arrowRight",
  pageup: "pageUp",
  pagedown: "pageDown",
  home: "home",
  end: "end",
  space: "space",
  escape: "escape",
  esc: "escape",
  enter: "enter",
  return: "return",
  backspace: "backspace",
  delete: "delete",
  deleteforward: "deleteForward",
};

const SINGLE_CHARACTER_KEYS = new Set<KeyEquivalent>([
  "a",
  "b",
  "c",
  "d",
  "e",
  "f",
  "g",
  "h",
  "i",
  "j",
  "k",
  "l",
  "m",
  "n",
  "o",
  "p",
  "q",
  "r",
  "s",
  "t",
  "u",
  "v",
  "w",
  "x",
  "y",
  "z",
  "0",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  ".",
  ",",
  ";",
  "=",
  "+",
  "-",
  "[",
  "]",
  "{",
  "}",
  "«",
  "»",
  "(",
  ")",
  "/",
  "\\",
  "'",
  "`",
  "§",
  "^",
  "@",
  "$",
]);

const isSingleCharacterKey = (value: string): value is KeyEquivalent =>
  SINGLE_CHARACTER_KEYS.has(value as KeyEquivalent);

const parseKeyBindingValue = (value: string): KeyBinding | null => {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return null;
  const parts = normalized
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const keyToken = parts[parts.length - 1];
  const modifiers: KeyModifier[] = [];
  for (const part of parts.slice(0, -1)) {
    const modifier = MODIFIER_ALIASES[part];
    if (!modifier) return null;
    modifiers.push(modifier);
  }
  if (keyToken.length === 1) {
    if (!isSingleCharacterKey(keyToken)) return null;
    if (modifiers.length === 0) {
      return { kind: "search", char: keyToken };
    }
    return { kind: "shortcut", shortcut: { key: keyToken, modifiers } };
  }
  const namedKey = NAMED_KEYS[keyToken];
  if (!namedKey) return null;
  return { kind: "shortcut", shortcut: { key: namedKey, modifiers } };
};

export const parseKeyBinding = (
  value: string,
  fallback: string,
): KeyBinding => {
  const parsed = parseKeyBindingValue(value) ?? parseKeyBindingValue(fallback);
  if (parsed) return parsed;
  const fallbackChar = fallback.trim().toLowerCase();
  return {
    kind: "search",
    char: isSingleCharacterKey(fallbackChar) ? fallbackChar : "h",
  };
};

export interface LabeledKeyBinding {
  label: string;
  binding: KeyBinding;
}

const bindingKeyOf = (binding: KeyBinding): string =>
  binding.kind === "search"
    ? `search:${binding.char}`
    : `shortcut:${[...binding.shortcut.modifiers].sort().join("+")}+${binding.shortcut.key}`;

export const findDuplicateKeyBindings = (
  entries: LabeledKeyBinding[],
): string[] => {
  const labelsByKey = new Map<string, string[]>();
  for (const entry of entries) {
    const key = bindingKeyOf(entry.binding);
    labelsByKey.set(key, [...(labelsByKey.get(key) ?? []), entry.label]);
  }
  const duplicates: string[] = [];
  for (const labels of labelsByKey.values()) {
    if (labels.length > 1) duplicates.push(labels.join("・"));
  }
  return duplicates;
};
