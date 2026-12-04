import { memberTable, organizationTable } from "@auth-schema";
import { groupInviteTable, joinAttemptTable } from "@schema";
import { and, db, eq, isNull, lte, sql } from "void/db";
import type { SQL } from "void/db";
import { generateInviteCode } from "../shared/inviteCode";
import type { InviteCode } from "../shared/inviteCode";
import { AVATARS } from "../shared/avatars";
import { MAX_GROUPS_PER_USER } from "../shared/myGroups";
import { membershipRank } from "./groups";

/** 招待コードの有効期限(設計 §4.4)。 */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// 参加の試行の上限(設計 §4.4)。どちらも出典のある数値ではない(仮決め)。
/** 同じ人が、この時間のうちに試せる数。 */
export const USER_ATTEMPT_WINDOW_MS = 10 * 60 * 1000;
export const USER_ATTEMPT_LIMIT = 10;
/** アプリ全体で、この時間のうちに試せる数。アカウントを増やして試す回数を増やせないようにする。 */
export const APP_ATTEMPT_WINDOW_MS = 60 * 60 * 1000;
export const APP_ATTEMPT_LIMIT = 300;

export type Invite = { code: InviteCode; expiresAt: number };

const gi = groupInviteTable;

/**
 * グループの今の招待コード。無いか期限が切れていれば、新しいコードを出す(C3 を開いたとき)。
 * 切れたコードには revoked_at も入れるが、参加の画面には「期限切れ」と出す(refusalReason の順)。
 */
export function currentInvite(groupId: string, userId: string, now: number): Promise<Invite> {
  return replaceInvite(groupId, userId, now, lte(gi.expiresAt, now));
}

/** コードを出し直す(F-2.6)。今のコードは取り消し、使えなくする。 */
export function reissueInvite(groupId: string, userId: string, now: number): Promise<Invite> {
  return replaceInvite(groupId, userId, now, sql`1`);
}

/**
 * `stale` に当たる今のコードを取り消し、取り消していないコードが無ければ新しいコードを入れ、それを返す。
 * 取り消していないコードは、部分一意索引でグループごとに1つに限る。同時に開いても2つにはならず、
 * 後から入れようとしたほうは何もしないで、先に入ったコードを返す。
 * ほかのグループのコードと同じ値を引いたときも何も入らないので、作り直す。
 */
async function replaceInvite(
  groupId: string,
  userId: string,
  now: number,
  stale: SQL,
): Promise<Invite> {
  for (let tries = 0; tries < 3; tries += 1) {
    const [, , [invite]] = await db.batch([
      db
        .update(gi)
        .set({ revokedAt: now })
        .where(and(eq(gi.groupId, groupId), isNull(gi.revokedAt), stale)),
      db
        .insert(gi)
        .values({
          code: generateInviteCode(),
          groupId,
          createdBy: userId,
          expiresAt: now + INVITE_TTL_MS,
          usedCount: 0,
        })
        .onConflictDoNothing(),
      db
        .select({ code: gi.code, expiresAt: gi.expiresAt })
        .from(gi)
        .where(and(eq(gi.groupId, groupId), isNull(gi.revokedAt))),
    ]);
    if (invite) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 表に入るのは generateInviteCode の値だけ
      return { code: invite.code as InviteCode, expiresAt: invite.expiresAt };
    }
  }
  throw new Error("invites: 招待コードを3回続けて作れなかった");
}

export type JoinError =
  | "user_attempt_limit"
  | "app_attempt_limit"
  | "not_found"
  | "already_member"
  | "expired"
  | "revoked"
  | "group_limit";

/** 断った理由ごとの、HTTP の状態と画面に出す文言。 */
export const JOIN_ERRORS: Record<
  JoinError,
  { status: 403 | 404 | 409 | 410 | 429; message: string }
> = {
  user_attempt_limit: {
    status: 429,
    message: "続けて試せる回数を超えました。10分ほど待ってからもう一度お試しください。",
  },
  app_attempt_limit: {
    status: 429,
    message: "いまは参加を受け付けられません。時間をおいてもう一度お試しください。",
  },
  not_found: {
    status: 404,
    message: "このコードは見つかりません。届いたコードをもう一度確かめてください。",
  },
  already_member: { status: 409, message: "すでにこのグループのメンバーです。" },
  expired: {
    status: 410,
    message: "このコードは有効期限(7日)が切れています。オーナーに新しいコードをもらってください。",
  },
  revoked: {
    status: 410,
    message: "このコードは取り消されました。オーナーに新しいコードをもらってください。",
  },
  group_limit: {
    status: 403,
    message: `グループは1人${MAX_GROUPS_PER_USER}つまでです。ほかのグループから抜けると、参加できます。`,
  },
};

export type JoinedGroup = {
  groupId: string;
  groupName: string;
  ownerName: string | null;
  memberCount: number;
};

export type JoinResult =
  | ({ ok: true } & JoinedGroup)
  | { ok: false; reason: Exclude<JoinError, "already_member"> }
  | { ok: false; reason: "already_member"; groupId: string };

/**
 * 招待コードでグループに入る(F-2.5。設計 §4.4)。試行を数えてから、コードを引く。
 * member の行は自前で入れる。Better Auth の addMember は displayName(`input: false`)を入れられず、
 * 同じ人が同時に送ると2行入りうるため。行は、コードが有効・まだメンバーでない・3つ未満、を条件にした1文で入れる。
 */
export async function joinGroup(input: {
  userId: string;
  code: InviteCode;
  displayName: string;
  now: number;
}): Promise<JoinResult> {
  const { userId, code, now } = input;
  if (!(await claimJoinAttempt(userId, now))) {
    return { ok: false, reason: await attemptLimitReason(userId, now) };
  }

  const memberId = crypto.randomUUID();
  const [joined] = await insertMemberWithCode({ ...input, memberId });
  if (!joined) {
    return refusalReason(userId, code, now);
  }
  // つくる(createGroup)と同時に送られると、つくる側の数え方は1文ではないので4つ目ができうる。
  // つくる側と同じく、入った後に何番目かを数え、4番目以降なら自分の行を消す。
  if ((await membershipRank(userId, joined.groupId)) > MAX_GROUPS_PER_USER) {
    await db.delete(memberTable).where(eq(memberTable.id, memberId));
    return { ok: false, reason: "group_limit" };
  }
  await db
    .update(gi)
    .set({ usedCount: sql`${gi.usedCount} + 1` })
    .where(eq(gi.code, code));
  return { ok: true, ...(await joinedGroup(joined.groupId)) };
}

const ja = joinAttemptTable;

const attemptsByUser = (userId: string, now: number) =>
  sql<number>`(select count(*) from ${ja} where ${ja.userId} = ${userId} and ${ja.at} > ${now - USER_ATTEMPT_WINDOW_MS})`;
const attemptsInApp = (now: number) =>
  sql<number>`(select count(*) from ${ja} where ${ja.at} > ${now - APP_ATTEMPT_WINDOW_MS})`;

/**
 * 上限に当たっていなければ試行を1行入れ、true を返す。読んでから入れると同時に届いた要求がどちらも通るので、
 * 確かめと記録を1つの SQL にする(database-rules)。断った試行は入れない。
 */
async function claimJoinAttempt(userId: string, now: number): Promise<boolean> {
  const rows = await db
    .insert(ja)
    .select(
      sql`select ${crypto.randomUUID()}, ${userId}, ${now}
          where ${attemptsByUser(userId, now)} < ${USER_ATTEMPT_LIMIT}
            and ${attemptsInApp(now)} < ${APP_ATTEMPT_LIMIT}`,
    )
    .returning({ id: ja.id });
  return rows.length > 0;
}

async function attemptLimitReason(
  userId: string,
  now: number,
): Promise<"user_attempt_limit" | "app_attempt_limit"> {
  const row = await db.get<{ byUser: number }>(
    sql`select ${attemptsByUser(userId, now)} as byUser`,
  );
  return (row?.byUser ?? 0) >= USER_ATTEMPT_LIMIT ? "user_attempt_limit" : "app_attempt_limit";
}

/**
 * そのグループでいちばん使われていないアバター。同じ数なら AVATARS の順で前のもの。
 * 外側の文の group_invite の行からグループを読むので、insertMemberWithCode の中でだけ使う。
 */
const leastUsedAvatar = () => {
  const m = memberTable;
  const choices = sql.join(
    AVATARS.map((avatar, order) => sql`(${avatar}, ${order})`),
    sql`, `,
  );
  return sql`(select column1 from (values ${choices})
      order by (select count(*) from ${m} where ${m.organizationId} = ${gi.groupId} and ${m.avatar} = column1), column2
      limit 1)`;
};

/** 列の順は member の定義の順(id・organizationId・userId・role・createdAt・displayName・avatar)。 */
function insertMemberWithCode(input: {
  memberId: string;
  userId: string;
  code: InviteCode;
  displayName: string;
  now: number;
}) {
  const m = memberTable;
  const { memberId, userId, code, displayName, now } = input;
  return db
    .insert(m)
    .select(
      sql`select ${memberId}, ${gi.groupId}, ${userId}, 'member', ${now}, ${displayName}, ${leastUsedAvatar()}
          from ${gi}
          where ${gi.code} = ${code} and ${gi.revokedAt} is null and ${gi.expiresAt} > ${now}
            and not exists (select 1 from ${m} where ${m.organizationId} = ${gi.groupId} and ${m.userId} = ${userId})
            and (select count(*) from ${m} where ${m.userId} = ${userId}) < ${MAX_GROUPS_PER_USER}`,
    )
    .returning({ groupId: m.organizationId });
}

/**
 * 入れなかった理由。コードが無い → すでにメンバー → 期限切れ → 取り消し済み → 上限、の順に見る。
 * すでにメンバーなら、そのグループを開けるように groupId も返す。
 */
async function refusalReason(userId: string, code: InviteCode, now: number): Promise<JoinResult> {
  const [invite] = await db
    .select({ groupId: gi.groupId, expiresAt: gi.expiresAt, revokedAt: gi.revokedAt })
    .from(gi)
    .where(eq(gi.code, code));
  if (!invite) {
    return { ok: false, reason: "not_found" };
  }
  const [member] = await db
    .select({ id: memberTable.id })
    .from(memberTable)
    .where(and(eq(memberTable.organizationId, invite.groupId), eq(memberTable.userId, userId)));
  if (member) {
    return { ok: false, reason: "already_member", groupId: invite.groupId };
  }
  if (invite.expiresAt <= now) {
    return { ok: false, reason: "expired" };
  }
  if (invite.revokedAt !== null) {
    return { ok: false, reason: "revoked" };
  }
  return { ok: false, reason: "group_limit" };
}

/** 参加の結果のカードに出す、グループの名前・オーナーの表示名・人数。 */
async function joinedGroup(groupId: string): Promise<JoinedGroup> {
  const m = memberTable;
  const [row] = await db
    .select({
      groupName: organizationTable.name,
      ownerName: sql<
        string | null
      >`(select ${m.displayName} from ${m} where ${m.organizationId} = ${groupId} and ${m.role} = 'owner' order by ${m.createdAt} limit 1)`,
      memberCount: sql<number>`(select count(*) from ${m} where ${m.organizationId} = ${groupId})`,
    })
    .from(organizationTable)
    .where(eq(organizationTable.id, groupId));
  if (!row) {
    throw new Error("invites: 入ったグループが見つからない");
  }
  return { groupId, ...row };
}
