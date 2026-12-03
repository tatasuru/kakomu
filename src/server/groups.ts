import { memberTable } from "@auth-schema";
import { count, db, eq } from "void/db";

/** 1人が入れるグループの数(F-2.3)。つくったものと参加したものを合わせて数える。 */
export const MAX_GROUPS_PER_USER = 3;

/** その人が入っているグループの数。つくるとき(auth.ts の organizationLimit)と参加するときの両方で使う。 */
export async function countMyGroups(userId: string): Promise<number> {
  const [row] = await db
    .select({ groups: count() })
    .from(memberTable)
    .where(eq(memberTable.userId, userId));
  return row?.groups ?? 0;
}
