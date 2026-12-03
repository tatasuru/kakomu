import { emailQuotaTable, loginCodeSendTable } from "@schema";
import { db, eq, sql } from "void/db";
import { jstDay } from "../shared/time";
import { sendLoginCodeEmail } from "./email";

// 送りすぎの上限(設計 §4.1)。どれも出典のある数値ではない。
/** 同じ IP から、この時間のうちに送れる数。家族が同じ回線から続けて送ると2人目が待つので、P1-1 で見直す。 */
export const IP_WINDOW_MS = 60_000;
export const IP_SEND_LIMIT = 1;
/** 同じアドレスには、この時間をあけないと送らない。 */
export const EMAIL_INTERVAL_MS = 60_000;
/** アプリ全体で1日(JST)に送る数。Resend の無料枠(1日100通)に余裕を残す。 */
export const DAILY_SEND_LIMIT = 80;

export type LoginCodeError = "ip_limit" | "email_too_soon" | "daily_cap" | "send_failed";

/** 断った理由ごとの、HTTP の状態と画面に出す文言。 */
export const LOGIN_CODE_ERRORS: Record<LoginCodeError, { status: 429 | 502; message: string }> = {
  ip_limit: { status: 429, message: "続けては送れません。1分ほど待ってからもう一度" },
  email_too_soon: {
    status: 429,
    message: "このアドレスには、さっきコードを送りました。1分ほど待ってからもう一度",
  },
  daily_cap: { status: 429, message: "いまはコードを送れません。時間をおいてもう一度" },
  send_failed: { status: 502, message: "送れませんでした。時間をおいてもう一度" },
};

export type LoginCodeResult = { ok: true } | { ok: false; reason: LoginCodeError };

/** これまでの送信の記録のうち、判定に使う値。 */
export interface SendHistory {
  now: number;
  sendsFromIpInWindow: number;
  lastSentToEmailAt: number | null;
}

/**
 * IP → アドレスの順に、送ってよいかを決める。1日の上限は email_quota の1文で数えるので、ここでは見ない。
 * 送るかどうかは claimSendSlot の SQL が同じ条件で決める。この関数は、断った理由を選ぶのに使う。
 */
export function decideLoginCodeSend(
  history: SendHistory,
): { ok: true } | { ok: false; reason: "ip_limit" | "email_too_soon" } {
  if (history.sendsFromIpInWindow >= IP_SEND_LIMIT) {
    return { ok: false, reason: "ip_limit" };
  }
  if (
    history.lastSentToEmailAt !== null &&
    history.now - history.lastSentToEmailAt < EMAIL_INTERVAL_MS
  ) {
    return { ok: false, reason: "email_too_soon" };
  }
  return { ok: true };
}

/**
 * コードを送る。IP とアドレスの上限 → 1日の上限の順に確かめ、通ったときだけ `issueCode` でコードを作って送る。
 * `email` は正規化済み(src/shared/schemas.ts)。`issueCode` は Better Auth の createVerificationOTP を呼ぶ。
 */
export async function sendLoginCode(
  { email, ip, now }: { email: string; ip: string; now: number },
  issueCode: (email: string) => Promise<string>,
): Promise<LoginCodeResult> {
  const emailHash = await sha256Hex(email);
  if (!(await claimSendSlot(emailHash, ip, now))) {
    const decision = decideLoginCodeSend(await readSendHistory(emailHash, ip, now));
    if (decision.ok) {
      throw new Error("loginCode: 送信の枠を取れなかったのに、上限に当たっていない");
    }
    return decision;
  }
  // 数えてから送る。送れなかったら数を戻す。送信の記録(login_code_send)は戻さず、次は1分待たせる。
  const day = jstDay(now);
  if (!(await reserveDailySend(day))) {
    return { ok: false, reason: "daily_cap" };
  }
  const code = await issueCode(email);
  if (!(await sendLoginCodeEmail(email, code))) {
    await releaseDailySend(day);
    return { ok: false, reason: "send_failed" };
  }
  return { ok: true };
}

const t = loginCodeSendTable;

/** 窓の中で、同じ IP から送った数(SQL のサブクエリ)。 */
const sendsFromIpInWindow = (ip: string, now: number) =>
  sql<number>`(select count(*) from ${t} where ${t.ip} = ${ip} and ${t.createdAt} > ${now - IP_WINDOW_MS})`;

/** 同じアドレスに最後に送った時刻(SQL のサブクエリ)。まだ送っていなければ null。 */
const lastSentToEmailAt = (emailHash: string) =>
  sql<number | null>`(select max(${t.createdAt}) from ${t} where ${t.emailHash} = ${emailHash})`;

/**
 * IP とアドレスの上限に当たっていなければ送信の記録を1行入れ、true を返す。
 * 読んでから入れると、同時に届いた要求がどちらも通るので、確かめと記録を1つの SQL にする(database-rules)。
 * 条件は decideLoginCodeSend と同じ。まだ送っていないアドレスは、最後の送信を 0 として比べる。
 */
async function claimSendSlot(emailHash: string, ip: string, now: number): Promise<boolean> {
  const rows = await db
    .insert(t)
    .select(
      sql`select ${crypto.randomUUID()}, ${emailHash}, ${ip}, ${now}
          where ${sendsFromIpInWindow(ip, now)} < ${IP_SEND_LIMIT}
            and ifnull(${lastSentToEmailAt(emailHash)}, 0) <= ${now - EMAIL_INTERVAL_MS}`,
    )
    .returning({ id: t.id });
  return rows.length > 0;
}

async function readSendHistory(emailHash: string, ip: string, now: number): Promise<SendHistory> {
  const row = await db.get<Omit<SendHistory, "now">>(
    sql`select ${sendsFromIpInWindow(ip, now)} as sendsFromIpInWindow,
               ${lastSentToEmailAt(emailHash)} as lastSentToEmailAt`,
  );
  return { now, ...row };
}

/** その日の送信数を1つ増やす。上限に達していたら増やさず false を返す。 */
async function reserveDailySend(day: string): Promise<boolean> {
  const q = emailQuotaTable;
  const rows = await db
    .insert(q)
    .values({ day, sentCount: 1 })
    .onConflictDoUpdate({
      target: q.day,
      set: { sentCount: sql`${q.sentCount} + 1` },
      setWhere: sql`${q.sentCount} < ${DAILY_SEND_LIMIT}`,
    })
    .returning({ sentCount: q.sentCount });
  return rows.length > 0;
}

/** 送れなかった分を戻す。日付が替わっていても、増やした日の行を戻す。 */
async function releaseDailySend(day: string): Promise<void> {
  const q = emailQuotaTable;
  await db
    .update(q)
    .set({ sentCount: sql`${q.sentCount} - 1` })
    .where(eq(q.day, day));
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
