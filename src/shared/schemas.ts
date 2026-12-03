import { z } from "zod";

/**
 * メールアドレス。前後の空白を取り、小文字にそろえてから形を確かめる。
 * Better Auth もアドレスを小文字にして扱うので、送りすぎの数え方と同じ値になる。
 */
const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** POST /api/login/code の body。 */
export const loginCodeRequestSchema = z.object({ email: emailSchema }).strict();
