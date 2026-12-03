import { z } from "zod";
import { STORE_KINDS } from "./stores";

/**
 * メールアドレス。前後の空白を取り、小文字にそろえてから形を確かめる。
 * Better Auth もアドレスを小文字にして扱うので、送りすぎの数え方と同じ値になる。
 */
const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** POST /api/login/code の body。 */
export const loginCodeRequestSchema = z.object({ email: emailSchema }).strict();

/** グループの名前。前後の空白を取ってから数える。 */
export const groupNameSchema = z.string().trim().min(1).max(20);

/** グループの中の表示名(設計 §4.2 の member.displayName)。 */
export const displayNameSchema = z.string().trim().min(1).max(20);

/** POST /api/groups の body。売り場は初期の5つから1つ以上、重ねずに選ぶ。 */
export const createGroupRequestSchema = z
  .object({
    name: groupNameSchema,
    displayName: displayNameSchema,
    storeKinds: z
      .array(z.enum(STORE_KINDS))
      .min(1)
      .max(STORE_KINDS.length)
      .refine((kinds) => new Set(kinds).size === kinds.length),
  })
  .strict();
