import { memberTable, organizationTable } from "@auth-schema";
import { groupInviteTable } from "@schema";
import type { CloudContext } from "void";
import { and, db, eq, exists, isNull, ne, or, sql } from "void/db";
import type { SQL } from "void/db";
import type { UpdateMeRequest } from "../shared/schemas";
import { publishToGroup } from "./live";

// メンバーの操作(F-2.8。設計 §4.2)。Better Auth の remove-member・leave・update-member-role は使わない。
// liveEpoch を上げることと member を消すことを、1つの db.batch(D1 ではトランザクション)にまとめるため。
// どの関数も、呼ぶ側が requireMember / requireOwner で操作する人を確かめておく。

const m = memberTable;
const o = organizationTable;

/** 断った理由ごとの、HTTP の状態と画面に出す文言。 */
export const MEMBER_ERRORS = {
  not_found: { status: 404, message: "そのメンバーはもういません。" },
  last_owner: {
    status: 409,
    message:
      "オーナーがあなただけなので、抜けられません。ほかのメンバーに引き継いでから抜けてください。",
  },
} as const satisfies Record<string, { status: 404 | 409; message: string }>;

export type MemberError = keyof typeof MEMBER_ERRORS;
export type MemberResult = { ok: true } | { ok: false; reason: MemberError };

/** API の応答。断ったときは、理由ごとの状態と文言を返す。 */
export function memberResponse(c: CloudContext, result: MemberResult) {
  if (result.ok) {
    return c.json({ ok: true as const });
  }
  const { status, message } = MEMBER_ERRORS[result.reason];
  return c.json({ message }, status);
}

const OK: MemberResult = { ok: true };
const fail = (reason: MemberError): MemberResult => ({ ok: false, reason });

/** `where` に当たる member の行があるとき、だけ真になる条件。 */
const memberExists = (where: SQL | undefined) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(m)
      .where(where),
  );

/** liveEpoch を1つ上げ、上げた後の値を返す(設計 §7.1)。`when` が偽なら何もしない。 */
const bumpLiveEpoch = (groupId: string, when: SQL) =>
  db
    .update(o)
    .set({ liveEpoch: sql`${o.liveEpoch} + 1` })
    .where(and(eq(o.id, groupId), when))
    .returning({ liveEpoch: o.liveEpoch });

/**
 * メンバーが外れた・抜けたことを、古いトピックに新しい liveEpoch で知らせる(設計 §7.2)。member を消した後に呼ぶ。
 * 残るメンバーの画面は新しいトピックを購読し直す。外れた人は onSubscribe で断られる。
 */
async function announceNewEpoch(groupId: string, bumped: Array<{ liveEpoch: number }>) {
  const [row] = bumped;
  if (row) {
    await publishToGroup(groupId, row.liveEpoch - 1, { type: "members", liveEpoch: row.liveEpoch });
  }
}

/**
 * オーナーがほかのメンバーを外す。順番は「liveEpoch を上げる → 招待コードを取り消す → member を消す」。
 * 招待コードは7日・何人でも使えるので、取り消さないと外された人が手元のリンクで戻れる(設計 §4.2)。
 * 自分は外せない(抜けるのは leaveGroup)。
 */
export async function removeMember(input: {
  groupId: string;
  ownerUserId: string;
  memberId: string;
  now: number;
}): Promise<MemberResult> {
  const { groupId, ownerUserId, memberId, now } = input;
  const target = and(eq(m.id, memberId), eq(m.organizationId, groupId), ne(m.userId, ownerUserId));
  const gi = groupInviteTable;
  const [bumped, , removed] = await db.batch([
    bumpLiveEpoch(groupId, memberExists(target)),
    db
      .update(gi)
      .set({ revokedAt: now })
      .where(and(eq(gi.groupId, groupId), isNull(gi.revokedAt), memberExists(target))),
    db.delete(m).where(target).returning({ id: m.id }),
  ]);
  await announceNewEpoch(groupId, bumped);
  return removed.length > 0 ? OK : fail("not_found");
}

/**
 * 自分からグループを抜ける。最後のオーナーは抜けられない(引き継いでから抜ける)。
 * 順番は「liveEpoch を上げる → member を消す」。招待コードは取り消さない(戻るのを止める理由がないため)。
 * 抜けられるかの確かめと消すことを同じ batch の条件にするので、オーナー2人が同時に抜けても0人にならない。
 */
export async function leaveGroup(groupId: string, userId: string): Promise<MemberResult> {
  const mine = and(eq(m.organizationId, groupId), eq(m.userId, userId));
  const anotherOwner = memberExists(
    and(eq(m.organizationId, groupId), eq(m.role, "owner"), ne(m.userId, userId)),
  );
  const leavable = and(mine, or(ne(m.role, "owner"), anotherOwner));
  const [bumped, left] = await db.batch([
    bumpLiveEpoch(groupId, memberExists(leavable)),
    db.delete(m).where(leavable).returning({ id: m.id }),
  ]);
  if (left.length > 0) {
    await announceNewEpoch(groupId, bumped);
    return OK;
  }
  const [stillMember] = await db.select({ id: m.id }).from(m).where(mine);
  return fail(stillMember ? "last_owner" : "not_found");
}

/**
 * オーナーを引き継ぐ。「相手を owner にする」→「自分を member にする」の順で更新する(設計 §4.2)。
 * 2つ目は、相手が owner になっているときだけ行う。batch は全部が通るか何も残らないかなので、
 * 2つ目が失敗すると1つ目も戻り、オーナーは元の自分のまま。どちらの場合もオーナーは0人にならない。
 */
export async function transferOwnership(input: {
  groupId: string;
  ownerUserId: string;
  memberId: string;
}): Promise<MemberResult> {
  const { groupId, ownerUserId, memberId } = input;
  const target = and(eq(m.id, memberId), eq(m.organizationId, groupId), ne(m.userId, ownerUserId));
  const [promoted] = await db.batch([
    db.update(m).set({ role: "owner" }).where(target).returning({ id: m.id }),
    db
      .update(m)
      .set({ role: "member" })
      .where(
        and(
          eq(m.organizationId, groupId),
          eq(m.userId, ownerUserId),
          memberExists(and(target, eq(m.role, "owner"))),
        ),
      ),
  ]);
  return promoted.length > 0 ? OK : fail("not_found");
}

/** グループの中の自分の表示名かアバターを変える。アバターは、ほかのメンバーと同じものも選べる。 */
export async function updateMe(input: {
  groupId: string;
  userId: string;
  changes: UpdateMeRequest;
}): Promise<MemberResult> {
  const { groupId, userId, changes } = input;
  const updated = await db
    .update(m)
    .set(changes)
    .where(and(eq(m.organizationId, groupId), eq(m.userId, userId)))
    .returning({ id: m.id });
  return updated.length > 0 ? OK : fail("not_found");
}
