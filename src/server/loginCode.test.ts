import { emailQuotaTable, loginCodeSendTable } from "@schema";
import { db } from "void/db";
import type { createDb } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  DAILY_SEND_LIMIT,
  decideLoginCodeSend,
  EMAIL_INTERVAL_MS,
  IP_WINDOW_MS,
  LOGIN_CODE_ERRORS,
  sendLoginCode,
} from "./loginCode";
import type { LoginCodeResult } from "./loginCode";

const { sendLoginCodeEmail } = vi.hoisted(() => ({
  sendLoginCodeEmail: vi.fn(async (_to: string, _code: string) => true),
}));

// db だけを、migration を当てたメモリ上の SQLite に差し替える。上限の SQL は本物の SQLite で動く。
vi.mock("void/db", async (importOriginal) => {
  const actual = await importOriginal<{ createDb: typeof createDb }>();
  const { createSqliteDb } = await import("./testing/sqliteD1");
  return { ...actual, db: createSqliteDb(actual.createDb) };
});
vi.mock("./email", () => ({ sendLoginCodeEmail }));

const NOW = Date.parse("2026-12-03T03:00:00Z"); // JST 12:00

/** 本番では Better Auth の createVerificationOTP を呼ぶ関数。 */
const issueCode = vi.fn(async (_email: string) => "123456");

const send = (email: string, ip: string, now = NOW) => sendLoginCode({ email, ip, now }, issueCode);

const sentToday = async () => (await db.select().from(emailQuotaTable))[0]?.sentCount ?? 0;

function expectRefused(result: LoginCodeResult, status: number, message: string) {
  expect(result.ok).toBe(false);
  if (result.ok) {
    return;
  }
  expect(LOGIN_CODE_ERRORS[result.reason]).toEqual({ status, message });
}

beforeEach(async () => {
  await db.delete(loginCodeSendTable);
  await db.delete(emailQuotaTable);
  issueCode.mockClear();
  sendLoginCodeEmail.mockReset().mockResolvedValue(true);
});

describe("decideLoginCodeSend", () => {
  it.each([
    ["記録なし", 0, null, { ok: true }],
    ["同じ IP から窓の中で1通", 1, null, { ok: false, reason: "ip_limit" }],
    ["同じアドレスに 59.999 秒前", 0, NOW - 59_999, { ok: false, reason: "email_too_soon" }],
    ["同じアドレスに 60 秒前", 0, NOW - 60_000, { ok: true }],
    ["IP とアドレスの両方", 1, NOW - 1, { ok: false, reason: "ip_limit" }],
  ] as const)("%s", (_, sendsFromIpInWindow, lastSentToEmailAt, expected) => {
    expect(decideLoginCodeSend({ now: NOW, sendsFromIpInWindow, lastSentToEmailAt })).toEqual(
      expected,
    );
  });
});

describe("sendLoginCode", () => {
  it("コードを作って送り、その日の数を1つ増やす。アドレスそのものは記録しない", async () => {
    expect(await send("a@example.com", "10.0.0.1")).toEqual({ ok: true });

    expect(issueCode).toHaveBeenCalledWith("a@example.com");
    expect(sendLoginCodeEmail).toHaveBeenCalledWith("a@example.com", "123456");
    expect(await sentToday()).toBe(1);
    const [row] = await db.select().from(loginCodeSendTable);
    expect(row).toMatchObject({ ip: "10.0.0.1", createdAt: NOW });
    expect(row.emailHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("同じアドレスへの60秒以内の再送を断り、コードを作らない", async () => {
    await send("a@example.com", "10.0.0.1");

    expectRefused(
      await send("a@example.com", "10.0.0.2", NOW + EMAIL_INTERVAL_MS - 1),
      429,
      "このアドレスには、さっきコードを送りました。1分ほど待ってからもう一度",
    );
    expect(issueCode).toHaveBeenCalledTimes(1);
    expect(await sentToday()).toBe(1);

    expect(await send("a@example.com", "10.0.0.3", NOW + EMAIL_INTERVAL_MS)).toEqual({ ok: true });
  });

  it("同じ IP からの上限を超えると断り、コードを作らない", async () => {
    await send("a@example.com", "10.0.0.1");

    expectRefused(
      await send("b@example.com", "10.0.0.1", NOW + 1),
      429,
      "続けては送れません。1分ほど待ってからもう一度",
    );
    expect(issueCode).toHaveBeenCalledTimes(1);

    expect(await send("b@example.com", "10.0.0.1", NOW + IP_WINDOW_MS)).toEqual({ ok: true });
  });

  it("1日(JST)の81通目を断り、コードを作らない。日付が替わるとまた送れる", async () => {
    for (let i = 0; i < DAILY_SEND_LIMIT; i++) {
      expect(await send(`u${i}@example.com`, `10.0.1.${i}`)).toEqual({ ok: true });
    }

    expectRefused(
      await send("late@example.com", "10.0.2.1"),
      429,
      "いまはコードを送れません。時間をおいてもう一度",
    );
    expect(issueCode).toHaveBeenCalledTimes(DAILY_SEND_LIMIT);

    const nextJstDay = Date.parse("2026-12-03T15:00:00Z");
    expect(await send("late2@example.com", "10.0.2.2", nextJstDay)).toEqual({ ok: true });
  });

  it("送れなかったら 502 にしてその日の数を戻す。送信の記録は残し、60秒は再送させない", async () => {
    sendLoginCodeEmail.mockResolvedValueOnce(false);

    expectRefused(
      await send("a@example.com", "10.0.0.1"),
      502,
      "送れませんでした。時間をおいてもう一度",
    );
    expect(await sentToday()).toBe(0);

    expect((await send("a@example.com", "10.0.0.2", NOW + 1)).ok).toBe(false);
  });

  it("同じアドレスに同時に届いた要求は、1つだけ通る", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) => send("a@example.com", `10.0.3.${i}`)),
    );

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(issueCode).toHaveBeenCalledTimes(1);
    expect(await sentToday()).toBe(1);
  });
});
