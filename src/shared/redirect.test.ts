import { describe, expect, test } from "vite-plus/test";
import { loginPath, safeRedirect } from "./redirect";

describe("safeRedirect", () => {
  test.each([
    ["/g/x", "/g/x"],
    ["/g/x?tab=done", "/g/x?tab=done"],
    ["/g/x#item-1", "/g/x#item-1"],
    ["/g/x/log?page=2#top", "/g/x/log?page=2#top"],
    ["/", "/"],
  ])("同じオリジンのパス %s はそのまま通す", (input, expected) => {
    expect(safeRedirect(input)).toBe(expected);
  });

  test.each([
    "//evil.example",
    "//evil.example/g/x",
    String.raw`/\evil.example`,
    String.raw`\\evil.example`,
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    " //evil.example",
    "https://evil.example",
    "http://evil.example/g/x",
    "HTTPS://evil.example",
    "https:evil.example",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "//evil.example%2F..",
    "https:%2F%2Fevil.example",
    "%2F%2Fevil.example",
    // 解釈すると // で始まるパスになるもの。そのまま返すと、ブラウザが別のホストとして読む。
    "/.//evil.example",
    "/x/..//evil.example",
    "/%2e//evil.example",
  ])("外へ出る値 %j は / にする", (input) => {
    const result = safeRedirect(input);
    expect(new URL(result, "https://kakomu.example").origin).toBe("https://kakomu.example");
    expect(result.startsWith("//")).toBe(false);
  });

  test.each([
    "//evil.example",
    String.raw`/\evil.example`,
    "/\t/evil.example",
    "https://evil.example",
    "javascript:alert(1)",
  ])("testing-strategy の表の値 %j は / になる", (input) => {
    expect(safeRedirect(input)).toBe("/");
  });

  test.each([undefined, null, "", 42, ["/g/x"]])(
    "文字列でない値や空の値 %j は / にする",
    (input) => {
      expect(safeRedirect(input)).toBe("/");
    },
  );

  test("エンコードされた // はパスの中の文字として扱い、外へは出さない", () => {
    expect(safeRedirect("/%2F%2Fevil.example")).toBe("/%2F%2Fevil.example");
  });
});

describe("loginPath", () => {
  test("戻り先をクエリに入れる", () => {
    expect(loginPath("/g/x?tab=done")).toBe("/login?redirect=%2Fg%2Fx%3Ftab%3Ddone");
  });

  test("戻り先が / なら付けない", () => {
    expect(loginPath("/")).toBe("/login");
  });

  test("ログインの画面から戻った先も safeRedirect で元に戻る", () => {
    const redirect = new URL(loginPath("/g/x#a"), "https://kakomu.example").searchParams.get(
      "redirect",
    );
    expect(safeRedirect(redirect)).toBe("/g/x#a");
  });
});
