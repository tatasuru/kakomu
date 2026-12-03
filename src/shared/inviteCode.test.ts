import { describe, expect, test } from "vite-plus/test";
import {
  formatInviteCode,
  generateInviteCode,
  INVITE_CODE_ALPHABET,
  parseInviteCode,
} from "./inviteCode";

describe("generateInviteCode", () => {
  test("使う文字だけの8文字で、そのまま parseInviteCode を通る", () => {
    for (let i = 0; i < 200; i += 1) {
      const code = generateInviteCode();
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
      expect(parseInviteCode(code)).toBe(code);
    }
  });

  test("0〜255 のどの値でも、32文字のそれぞれに同じ数だけ当たる", () => {
    const counts = new Map<string, number>();
    for (let start = 0; start < 256; start += 8) {
      const code = generateInviteCode((bytes) => bytes.map((_, i) => start + i));
      for (const char of code) {
        counts.set(char, (counts.get(char) ?? 0) + 1);
      }
    }
    expect([...counts.keys()].sort().join("")).toBe(INVITE_CODE_ALPHABET.split("").sort().join(""));
    expect(new Set(counts.values())).toEqual(new Set([8]));
  });
});

describe("parseInviteCode", () => {
  test.each([
    ["ABCDEFGH", "ABCDEFGH"],
    ["ABCD-EFGH", "ABCDEFGH"],
    ["abcd-efgh", "ABCDEFGH"],
    [" abcd efgh ", "ABCDEFGH"],
    ["ＡＢＣＤ－ＥＦＧＨ", "ABCDEFGH"],
    ["ABCD　EFGH", "ABCDEFGH"],
    ["K7Q2-9XZM", "K7Q29XZM"],
  ])("%s をそろえて受け付ける", (input, expected) => {
    expect(parseInviteCode(input)).toBe(expected);
  });

  test.each([
    ["短い", "ABCDEFG"],
    ["長い", "ABCDEFGHJ"],
    ["使わない文字 0", "ABCDEFG0"],
    ["使わない文字 O", "ABCDEFGO"],
    ["使わない文字 1", "ABCDEFG1"],
    ["使わない文字 I", "ABCDEFGI"],
    ["記号", "ABCD_EFG"],
    ["空", ""],
  ])("%s は null", (_, input) => {
    expect(parseInviteCode(input)).toBeNull();
  });
});

describe("formatInviteCode", () => {
  test("4文字ずつハイフンで分ける", () => {
    const code = parseInviteCode("abcdefgh");
    expect(code && formatInviteCode(code)).toBe("ABCD-EFGH");
  });
});
