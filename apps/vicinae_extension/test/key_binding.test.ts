import { describe, expect, test } from "vitest";
import {
  findDuplicateKeyBindings,
  parseKeyBinding,
} from "../src/key_binding.js";

describe("parseKeyBinding", () => {
  test("修飾なし1文字を検索キーとして返す", () => {
    expect(parseKeyBinding("h", "x")).toEqual({ kind: "search", char: "h" });
    expect(parseKeyBinding("H", "x")).toEqual({ kind: "search", char: "h" });
  });

  test("修飾付き表記をショートカットとして返す", () => {
    expect(parseKeyBinding("ctrl+h", "x")).toEqual({
      kind: "shortcut",
      shortcut: { key: "h", modifiers: ["ctrl"] },
    });
    expect(parseKeyBinding("shift+tab", "x")).toEqual({
      kind: "shortcut",
      shortcut: { key: "tab", modifiers: ["shift"] },
    });
    expect(parseKeyBinding("alt+arrowdown", "x")).toEqual({
      kind: "shortcut",
      shortcut: { key: "arrowDown", modifiers: ["opt"] },
    });
  });

  test("壊れた表記では既定値へ寄せる", () => {
    expect(parseKeyBinding("", "l")).toEqual({ kind: "search", char: "l" });
    expect(parseKeyBinding("bogus+h", "l")).toEqual({
      kind: "search",
      char: "l",
    });
    expect(parseKeyBinding("ctrl+unknownkey", "tab")).toEqual({
      kind: "shortcut",
      shortcut: { key: "tab", modifiers: [] },
    });
  });

  test("許可集合の外の1文字は既定値へ寄せる", () => {
    expect(parseKeyBinding("!", "m")).toEqual({ kind: "search", char: "m" });
    expect(parseKeyBinding("ctrl+!", "r")).toEqual({
      kind: "search",
      char: "r",
    });
  });
});

describe("findDuplicateKeyBindings", () => {
  test("同じ検索文字を持つアクションの組を返す", () => {
    const duplicates = findDuplicateKeyBindings([
      { label: "音量を下げる", binding: parseKeyBinding("h", "h") },
      { label: "音量を上げる", binding: parseKeyBinding("h", "l") },
      { label: "ミュート切替", binding: parseKeyBinding("m", "m") },
    ]);

    expect(duplicates).toEqual(["音量を下げる・音量を上げる"]);
  });

  test("同じショートカットを持つアクションの組を返す", () => {
    const duplicates = findDuplicateKeyBindings([
      { label: "リセット", binding: parseKeyBinding("ctrl+r", "r") },
      { label: "ミュート切替", binding: parseKeyBinding("ctrl+r", "m") },
    ]);

    expect(duplicates).toEqual(["リセット・ミュート切替"]);
  });

  test("重複が無ければ空を返す", () => {
    const duplicates = findDuplicateKeyBindings([
      { label: "音量を下げる", binding: parseKeyBinding("h", "h") },
      { label: "音量を上げる", binding: parseKeyBinding("l", "l") },
      { label: "出力先を変更", binding: parseKeyBinding("tab", "tab") },
    ]);

    expect(duplicates).toEqual([]);
  });
});
