import { z } from "zod";
import { parseInviteCode } from "./inviteCode";
import { MAX_STORES, OTHER_STORE_NAME, STORE_KINDS } from "./stores";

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

/** PATCH /api/g/:groupId/members/me の body(自分の表示名を変える)。 */
export const renameRequestSchema = z.object({ displayName: displayNameSchema }).strict();

/** PUT /api/g/:groupId/owner の body(オーナーを引き継ぐ相手の member.id)。 */
export const transferRequestSchema = z.object({ memberId: z.string().min(1).max(64) }).strict();

/** POST /api/join の body。 */
export const joinRequestSchema = z
  .object({ code: inviteCodeSchema, displayName: displayNameSchema })
  .strict();

/** 売り場の名前(設計 §5.1)。前後の空白を取ってから数える。「その他」は品目の行き先の名前なので使えない。 */
export const storeNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(12)
  .refine((name) => name !== OTHER_STORE_NAME);

/**
 * PUT /api/g/:groupId/stores の body。売り場の全部を、並べたい順に送る(F-5.1・F-5.2)。
 * id の無い行は新しい売り場。8つまで、表示は1つ以上、名前と id は重ねない。
 */
export const saveStoresRequestSchema = z
  .object({
    stores: z
      .array(
        z
          .object({
            id: z.string().min(1).max(64).optional(),
            name: storeNameSchema,
            visible: z.boolean(),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_STORES)
      .refine((stores) => stores.some((store) => store.visible))
      .refine((stores) => new Set(stores.map((store) => store.name)).size === stores.length)
      .refine((stores) => {
        const ids = stores.flatMap((store) => (store.id ? [store.id] : []));
        return new Set(ids).size === ids.length;
      }),
  })
  .strict();

export type SaveStoresRequest = z.infer<typeof saveStoresRequestSchema>;
