import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { sendLoginCodeEmail } from "./email";

const { env } = vi.hoisted(() => ({
  env: { EMAIL_MODE: "resend", EMAIL_FROM: "KAKOMU <noreply@example.com>", RESEND_API_KEY: "re_x" },
}));
vi.mock("void/env", () => ({ env }));

const CODE = "482913";
const fetchMock = vi.fn<typeof fetch>();
const logs: Array<string> = [];

beforeEach(() => {
  env.EMAIL_MODE = "resend";
  fetchMock.mockReset().mockResolvedValue(new Response('{"id":"x"}', { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  logs.length = 0;
  for (const level of ["log", "info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: Array<unknown>) => {
      logs.push(args.map(String).join(" "));
    });
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sendLoginCodeEmail(resend)", () => {
  it("Resend に件名とコード入りの本文を送り、コードをログに出さない", async () => {
    expect(await sendLoginCodeEmail("a@example.com", CODE)).toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer re_x");
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      from: "KAKOMU <noreply@example.com>",
      to: ["a@example.com"],
      subject: "KAKOMU のログインコード",
    });
    expect(body.text).toContain(CODE);
    expect(logs.join("\n")).not.toContain(CODE);
  });

  it("Resend がエラーを返したら false。ログにコードも応答の本文も出さない", async () => {
    fetchMock.mockResolvedValue(
      new Response(`{"name":"validation_error","message":"${CODE}"}`, { status: 422 }),
    );

    expect(await sendLoginCodeEmail("a@example.com", CODE)).toBe(false);
    expect(logs.join("\n")).toContain("422");
    expect(logs.join("\n")).not.toContain(CODE);
  });

  it("Resend に届かなかったら false。ログにコードを出さない", async () => {
    fetchMock.mockRejectedValue(new TypeError(`fetch failed ${CODE}`));

    expect(await sendLoginCodeEmail("a@example.com", CODE)).toBe(false);
    expect(logs.join("\n")).not.toContain(CODE);
  });
});

describe("sendLoginCodeEmail(log)", () => {
  it("Resend を呼ばず、コードをログに出す", async () => {
    env.EMAIL_MODE = "log";

    expect(await sendLoginCodeEmail("a@example.com", CODE)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logs.join("\n")).toContain(CODE);
  });
});
