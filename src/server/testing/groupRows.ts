import { memberTable, organizationTable, userTable } from "@auth-schema";
import {
  aiUsageTable,
  aiUserUsageTable,
  dinnerAskTable,
  dinnerNoticeTable,
  dinnerTable,
  dinnerVoteTable,
  dishCacheTable,
  dishLogTable,
  dishRecipeTable,
  groupInviteTable,
  itemAddTable,
  itemMemoryTable,
  itemRequestTable,
  itemTable,
  joinAttemptTable,
  storeTable,
} from "@schema";
import { db } from "void/db";

/**
 * テスト専用。`vi.mock("void/db")` で createSqliteDb に差し替えた db に、人とグループの行を入れる。
 * 外部キーが効いているので、member より先に user と organization を入れる。
 */
export async function insertUser(id: string): Promise<void> {
  const now = new Date();
  await db
    .insert(userTable)
    .values({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now });
}

/** Better Auth の createOrganization が入れるのと同じ、グループとオーナーの行を入れる。 */
export async function insertGroup(
  groupId: string,
  ownerId: string,
  createdAt = new Date(),
): Promise<void> {
  await db
    .insert(organizationTable)
    .values({ id: groupId, name: groupId, slug: groupId, createdAt, liveEpoch: 0 });
  await insertMember(groupId, ownerId, "owner", createdAt);
}

export async function insertMember(
  groupId: string,
  userId: string,
  role: "owner" | "member",
  createdAt = new Date(),
): Promise<void> {
  await db.insert(memberTable).values({
    id: `${groupId}:${userId}`,
    organizationId: groupId,
    userId,
    role,
    createdAt,
  });
}

/**
 * 表を子から空にして、人を入れる(既定は tatsu・other の2人)。グループと売り場を使うテストの beforeEach で呼ぶ。
 */
export async function resetGroupRows(
  userIds: ReadonlyArray<string> = ["tatsu", "other"],
): Promise<void> {
  await db.delete(aiUsageTable);
  await db.delete(aiUserUsageTable);
  await db.delete(dinnerVoteTable);
  await db.delete(dinnerNoticeTable);
  await db.delete(dinnerAskTable);
  await db.delete(dinnerTable);
  await db.delete(dishCacheTable);
  await db.delete(dishLogTable);
  await db.delete(dishRecipeTable);
  await db.delete(itemAddTable);
  await db.delete(itemMemoryTable);
  await db.delete(itemTable);
  await db.delete(itemRequestTable);
  await db.delete(joinAttemptTable);
  await db.delete(groupInviteTable);
  await db.delete(storeTable);
  await db.delete(memberTable);
  await db.delete(organizationTable);
  await db.delete(userTable);
  for (const id of userIds) {
    await insertUser(id);
  }
}
