import { describe, expect, it } from "vite-plus/test";
import { isAllowedAuthPath } from "./authAllowlist";

describe("isAllowedAuthPath", () => {
  it.each([
    "/sign-in/email-otp",
    "/get-session",
    "/sign-out",
    "/organization/list",
    "/organization/set-active",
  ])("許可リストのパス %s を通す", (path) => {
    expect(isAllowedAuthPath(path)).toBe(true);
  });

  it.each([
    "/organization/create",
    "/organization/update-member-role",
    "/organization/get-full-organization",
    "/organization/list-members",
    "/organization/add-member",
    "/forget-password/email-otp",
    "/email-otp/request-password-reset",
    "/email-otp/send-verification-otp",
    "/sign-up/email",
    "/sign-in/social",
  ])("許可リストにないパス %s を断る", (path) => {
    expect(isAllowedAuthPath(path)).toBe(false);
  });

  it.each([
    ["末尾のスラッシュ", "/get-session/"],
    ["スラッシュの重なり", "//get-session"],
    ["スラッシュの重なり(途中)", "/organization//list"],
    ["%2F", "/organization%2Flist"],
    ["%2f", "/organization%2flist"],
    ["大文字", "/Get-Session"],
    [";x", "/get-session;x"],
    ["../", "/organization/list/../create"],
    ["../ で許可リストのパスに戻る", "/organization/create/../list"],
    ["./", "/./get-session"],
    ["クエリ付き", "/get-session?x=1"],
    ["/api/auth 付き", "/api/auth/get-session"],
    ["先頭のスラッシュなし", "get-session"],
    ["/ だけ", "/"],
    ["空文字", ""],
  ])("許可リストのパスに似た形(%s)を断る: %s", (_, path) => {
    expect(isAllowedAuthPath(path)).toBe(false);
  });
});
