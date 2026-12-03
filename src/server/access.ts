import { memberTable } from "@auth-schema";
import { HTTPException } from "hono/http-exception";
import type { CloudContext } from "void";
import { requireAuth } from "void/auth";
import type { AuthUser } from "void/auth";
import { and, db, eq } from "void/db";

type Member = typeof memberTable.$inferSelect;

/**
 * ログインしている人が、そのグループのメンバーかを確かめる(設計 §4.3)。権限の判定はここと requireOwner だけで行う。
 * メンバーでなければ 404。グループがあることを、メンバーでない人に知らせないため。
 * セッションのアクティブなグループは見ない。URL の groupId で毎回 member を引く。
 */
export async function requireMember(
  c: CloudContext,
  groupId: string,
): Promise<{ user: AuthUser; member: Member }> {
  const user = requireAuth(c);
  const [member] = await db
    .select()
    .from(memberTable)
    .where(and(eq(memberTable.organizationId, groupId), eq(memberTable.userId, user.id)))
    .limit(1);
  if (!member) {
    throw new HTTPException(404);
  }
  return { user, member };
}

/** オーナーだけの操作の入口。メンバーでなければ 404、オーナーでなければ 403。 */
export async function requireOwner(
  c: CloudContext,
  groupId: string,
): Promise<{ user: AuthUser; member: Member }> {
  const result = await requireMember(c, groupId);
  if (result.member.role !== "owner") {
    throw new HTTPException(403);
  }
  return result;
}
