import { z } from "zod";
import { parseInviteCode } from "./inviteCode";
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

/** グループの中の表示名の上限(設計 §4.2 の member.displayName。2026-12-03 にユーザーが12文字に決めた)。 */
export const DISPLAY_NAME_MAX = 12;
/** グループの中の表示名。前後の空白を取ってから数える。 */
export const displayNameSchema = z.string().trim().min(1).max(DISPLAY_NAME_MAX);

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

/** 招待コードの入力。ハイフン・空白・小文字・全角をそろえ、使う文字の8文字でなければ断る(設計 §4.4)。 */
export const inviteCodeSchema = z
  .string()
  .max(32)
  .transform((value, ctx) => {
    const code = parseInviteCode(value);
    if (!code) {
      ctx.addIssue({ code: "custom", message: "invalid invite code" });
      return z.NEVER;
    }
    return code;
  });

/** POST /api/join の body。 */
export const joinRequestSchema = z
  .object({ code: inviteCodeSchema, displayName: displayNameSchema })
  .strict();
