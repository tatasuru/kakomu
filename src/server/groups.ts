import { memberTable, organizationTable } from "@auth-schema";
import {
  aiUsageTable,
  dishLogTable,
  groupInviteTable,
  itemAddTable,
  itemMemoryTable,
  itemRequestTable,
  itemTable,
  storeTable,
} from "@schema";
import { APIError } from "better-auth/api";
import { and, asc, count, db, desc, eq, sql } from "void/db";
import { MAX_GROUPS_PER_USER } from "../shared/myGroups";
import type { MyGroup } from "../shared/myGroups";
import { STORE_KIND_NAMES, STORE_KINDS } from "../shared/stores";
import type { StoreKind } from "../shared/stores";

/** その人が入っているグループの数。つくるとき(auth.ts の organizationLimit)と参加するときの両方で使う。 */
export async function countMyGroups(userId: string): Promise<number> {
  const [row] = await db
    .select({ groups: count() })
    .from(memberTable)
    .where(eq(memberTable.userId, userId));
  return row?.groups ?? 0;
}

export type CreateGroupInput = {
  userId: string;
  name: string;
  displayName: string;
  storeKinds: ReadonlyArray<StoreKind>;
  now: number;
};

export type CreateGroupResult =
  | { ok: true; groupId: string }
  | { ok: false; reason: "group_limit" };

export const GROUP_LIMIT_MESSAGE = `グループは1人${MAX_GROUPS_PER_USER}つまでです。ほかのグループから抜けると、新しくつくれます。`;

/**
 * グループをつくる(設計 §4.2)。Better Auth の createOrganization でグループとオーナーの行を入れ、
 * そのあと表示名と売り場の行を入れる。`input: false` の displayName は createOrganization では入らないので2段になる。
 * 2段目が失敗したらグループを消す。D1 は対話的なトランザクションを使えないため。
 *
 * createOrganization は本番では `getAuth(c).api.createOrganization`。organizationLimit で3つまでを確かめ、
 * 作ったグループをセッションのアクティブなグループにする(`/` の行き先になる)。
 */
export async function createGroup(
  input: CreateGroupInput,
  createOrganization: (name: string, slug: string) => Promise<{ id: string }>,
): Promise<CreateGroupResult> {
  let groupId: string;
  try {
    // slug は必須だが使わない。createOrganization の前は id が決まっていないので、別の UUID を入れる。
    ({ id: groupId } = await createOrganization(input.name, crypto.randomUUID()));
  } catch (error) {
    if (isGroupLimitError(error)) {
      return { ok: false, reason: "group_limit" };
    }
    throw error;
  }

  try {
    // organizationLimit は数えてから作るので、同時に送られると4つ目ができる。作った後に順番を数え、
    // 4番目以降に入ったものだけを消す。どの要求から数えても順番は同じなので、上限までは残る。
    if ((await membershipRank(input.userId, groupId)) > MAX_GROUPS_PER_USER) {
      await deleteGroup(groupId);
      return { ok: false, reason: "group_limit" };
    }
    const chosen = new Set(input.storeKinds);
    const kinds = STORE_KINDS.filter((kind) => chosen.has(kind));
    await db.batch([
      db
        .update(memberTable)
        .set({ displayName: input.displayName })
        .where(and(eq(memberTable.organizationId, groupId), eq(memberTable.userId, input.userId))),
      db.insert(storeTable).values(
        kinds.map((kind, position) => ({
          id: crypto.randomUUID(),
          groupId,
          name: STORE_KIND_NAMES[kind],
          kind,
          position,
          visible: true,
          createdAt: input.now,
        })),
      ),
    ]);
  } catch (error) {
    await deleteGroup(groupId);
    throw error;
  }
  return { ok: true, groupId };
}

/**
 * そのグループが、その人の何番目に入ったグループか(1から)。入った時刻、同じなら member の id で並べる。
 * 抜けたグループは数えないので、上限の判定と同じものを数える。
 */
export async function membershipRank(userId: string, groupId: string): Promise<number> {
  const mine = db
    .select({ createdAt: memberTable.createdAt, id: memberTable.id })
    .from(memberTable)
    .where(and(eq(memberTable.organizationId, groupId), eq(memberTable.userId, userId)));
  const [row] = await db
    .select({ rank: count() })
    .from(memberTable)
    .where(
      and(
        eq(memberTable.userId, userId),
        sql`(${memberTable.createdAt}, ${memberTable.id}) <= (${mine})`,
      ),
    );
  return row?.rank ?? 0;
}

function isGroupLimitError(error: unknown): boolean {
  return (
    error instanceof APIError &&
    error.body?.code === "YOU_HAVE_REACHED_THE_MAXIMUM_NUMBER_OF_ORGANIZATIONS"
  );
}

/**
 * グループとアプリの表の行を消す。外部キーの cascade に頼らず、子の表から消す(設計 §5.4)。
 * グループにぶら下がる表を足したら、ここにも足す。join_attempt はグループを持たないので消さない。
 * ai_usage は外部キーが無いので、ここで消さないと残る。アプリ全体の行(`__app__`)は残す。
 */
export async function deleteGroup(groupId: string): Promise<void> {
  await db.batch([
    db.delete(dishLogTable).where(eq(dishLogTable.groupId, groupId)),
    db.delete(itemAddTable).where(eq(itemAddTable.groupId, groupId)),
    db.delete(itemMemoryTable).where(eq(itemMemoryTable.groupId, groupId)),
    db.delete(itemTable).where(eq(itemTable.groupId, groupId)),
    // 品目が依頼を指すので、品目の後に消す。
    db.delete(itemRequestTable).where(eq(itemRequestTable.groupId, groupId)),
    db.delete(storeTable).where(eq(storeTable.groupId, groupId)),
    db.delete(groupInviteTable).where(eq(groupInviteTable.groupId, groupId)),
    db.delete(aiUsageTable).where(eq(aiUsageTable.groupId, groupId)),
    db.delete(memberTable).where(eq(memberTable.organizationId, groupId)),
    db.delete(organizationTable).where(eq(organizationTable.id, groupId)),
  ]);
}

/** その人が入っているグループを、入った順に返す。グループの切り替え(F-2.7)に出す。 */
export function myGroups(userId: string): Promise<Array<MyGroup>> {
  const m = memberTable;
  const o = organizationTable;
  return db
    .select({
      id: o.id,
      name: o.name,
      role: sql<MyGroup["role"]>`${m.role}`,
      memberCount: db.$count(m, eq(m.organizationId, o.id)),
    })
    .from(m)
    .innerJoin(o, eq(o.id, m.organizationId))
    .where(eq(m.userId, userId))
    .orderBy(asc(m.createdAt), asc(m.id));
}

/** グループの名前と、メンバー(入った順)。メンバーかは呼ぶ側が requireMember で確かめておく。 */
export async function groupWithMembers(groupId: string): Promise<{
  name: string;
  members: Array<{
    id: string;
    userId: string;
    displayName: string | null;
    role: string;
    createdAt: Date;
  }>;
}> {
  const [group] = await db
    .select({ name: organizationTable.name })
    .from(organizationTable)
    .where(eq(organizationTable.id, groupId));
  if (!group) {
    throw new Error("groups: メンバーを確かめた後に、グループが見つからない");
  }
  const members = await db
    .select({
      id: memberTable.id,
      userId: memberTable.userId,
      displayName: memberTable.displayName,
      role: memberTable.role,
      createdAt: memberTable.createdAt,
    })
    .from(memberTable)
    .where(eq(memberTable.organizationId, groupId))
    .orderBy(asc(memberTable.createdAt), asc(memberTable.id));
  return { name: group.name, members };
}

/**
 * `/` の行き先のグループ。セッションのアクティブなグループにまだ入っていればそれ、
 * 抜けた・消えたなら最初に入ったグループ、1つも無ければ null。
 */
export async function homeGroupId(
  userId: string,
  activeGroupId: string | null | undefined,
): Promise<string | null> {
  const [row] = await db
    .select({ groupId: memberTable.organizationId })
    .from(memberTable)
    .where(eq(memberTable.userId, userId))
    .orderBy(
      desc(sql`${memberTable.organizationId} = ${activeGroupId ?? null}`),
      asc(memberTable.createdAt),
    )
    .limit(1);
  return row?.groupId ?? null;
}

/** グループの名前。groupId は requireMember を通したものを渡す。 */
export async function groupName(groupId: string): Promise<string> {
  const [row] = await db
    .select({ name: organizationTable.name })
    .from(organizationTable)
    .where(eq(organizationTable.id, groupId))
    .limit(1);
  return row?.name ?? "";
}
