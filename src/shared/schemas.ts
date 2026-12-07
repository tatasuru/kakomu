import { z } from "zod";
import { AVATARS } from "./avatars";
import { parseInviteCode } from "./inviteCode";
import { ITEM_STATUSES } from "./items";
import { MAX_STORES, OTHER_STORE_NAME, STORE_KINDS } from "./stores";
import { QUANTITY_MAX, UNITS } from "./units";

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

/** PATCH /api/g/:groupId/members/me の body。自分の表示名かアバターの、どちらか1つを変える。 */
export const updateMeRequestSchema = z.union([
  z.object({ displayName: displayNameSchema }).strict(),
  z.object({ avatar: z.enum(AVATARS) }).strict(),
]);
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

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

/** 画面から受け取る売り場の id。同じグループの売り場かは、サーバーが確かめる(設計 §6.6)。 */
export const storeIdSchema = z.string().min(1).max(64);

/**
 * PUT /api/g/:groupId/stores の body。売り場の全部を、並べたい順に送る(F-5.1・F-5.2)。
 * id の無い行は新しい売り場。8つまで、表示は1つ以上、名前と id は重ねない。
 * 消す売り場は deletedIds に id で書く。stores に無いだけの行は消さない(ほかの人が同時に足した行を消さないため)。
 * kind は売り場の種類(null は種類なし)。省くと、保存済みの行は変えず、足す行は名前から決める(kind を送らない古い画面のため)。
 */
export const saveStoresRequestSchema = z
  .object({
    stores: z
      .array(
        z
          .object({
            id: storeIdSchema.optional(),
            name: storeNameSchema,
            kind: z.enum(STORE_KINDS).nullable().optional(),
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
    deletedIds: z
      .array(storeIdSchema)
      .max(MAX_STORES)
      .refine((ids) => new Set(ids).size === ids.length)
      .default([]),
  })
  .strict()
  .refine(({ stores, deletedIds }) =>
    stores.every((store) => store.id === undefined || !deletedIds.includes(store.id)),
  );

export type SaveStoresRequest = z.infer<typeof saveStoresRequestSchema>;

/** 品目の名前(設計 §5.1 の item.name)。前後の空白を取ってから数える。 */
export const itemNameSchema = z.string().trim().min(1).max(40);

/** 品目の数量。0 より大きく、0.5刻み(設計 §5.1 の item.quantity)。 */
export const quantitySchema = z.number().positive().max(QUANTITY_MAX).multipleOf(0.5);

/** 品目の単位。空文字は「なし」(設計 §6.4)。 */
export const unitSchema = z.enum(UNITS);

/** 「×N」の上限(F-4.2)。 */
export const ITEM_MULTIPLIER_MAX = 99;

/**
 * POST /api/g/:groupId/items の body(F-3.1・F-4)。id は画面が `crypto.randomUUID()` でつくる(設計 §6.6)。
 * 数と単位は入力から読み取れたときだけ送り、無ければサーバーが覚えた品目・辞書・AI の既定を使う。
 * `multiplier` は「×N」。数(無ければ既定の数)に掛ける(設計 §6.4)。
 * 売り場・作った人・時刻・`assignedBy` はサーバーが決める。
 */
export const addItemRequestSchema = z
  .object({
    id: z.uuid(),
    name: itemNameSchema,
    quantity: quantitySchema.optional(),
    unit: unitSchema.optional(),
    multiplier: z.int().min(1).max(ITEM_MULTIPLIER_MAX).optional(),
  })
  .strict();

export type AddItemRequest = z.infer<typeof addItemRequestSchema>;

/**
 * PATCH /api/g/:groupId/items/:id の body(設計 §6.6 の表)。1回に変えるのは、状態・売り場・数量のどれか1つ。
 * `storeId: null` は「その他」。買った人・時刻・`updatedAt` はサーバーが入れる。
 */
export const updateItemRequestSchema = z.union([
  z.object({ status: z.enum(ITEM_STATUSES) }).strict(),
  z.object({ storeId: storeIdSchema.nullable() }).strict(),
  z.object({ quantity: quantitySchema, unit: unitSchema }).strict(),
]);

export type UpdateItemRequest = z.infer<typeof updateItemRequestSchema>;

/**
 * Web Push の配達サーバーのホスト(Chrome・Android は FCM、Firefox は Mozilla、Safari は Apple、Edge は Windows)。
 * サーバーは宛先の URL に POST するので、ほかのホストを受け取ると、Worker を任意の URL への中継に使われる。
 * ここに無いブラウザは通知をオンにできない。
 */
const PUSH_HOSTS = new Set(["fcm.googleapis.com", "updates.push.services.mozilla.com"]);
const PUSH_HOST_SUFFIXES = [".push.apple.com", ".notify.windows.com"];

/** 宛先の URL が、知っている配達サーバーの https か。保存の前と、送る前の両方で確かめる。 */
export function isPushEndpoint(endpoint: string): boolean {
  const url = URL.parse(endpoint);
  if (!url || url.protocol !== "https:" || url.port !== "" || url.username || url.password) {
    return false;
  }
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.has(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/**
 * PUT /api/push/subscription の body。ブラウザの PushSubscription.toJSON() の形から、使う項目だけ受け取る。
 * endpoint は配達サーバーの https の URL。鍵は base64url。
 */
export const pushSubscriptionSchema = z
  .object({
    endpoint: z
      .url({ protocol: /^https$/ })
      .max(2048)
      .refine(isPushEndpoint),
    keys: z
      .object({
        p256dh: z
          .string()
          .regex(/^[A-Za-z0-9_-]+$/)
          .max(256),
        auth: z
          .string()
          .regex(/^[A-Za-z0-9_-]+$/)
          .max(64),
      })
      .strip(),
  })
  .strip();

/** DELETE /api/push/subscription の body。 */
export const pushUnsubscribeSchema = z.object({ endpoint: z.url().max(2048) }).strict();

/** 依頼に添える一言の上限(docs/specs/web-push.md)。 */
export const REQUEST_MESSAGE_MAX = 20;
/** 1回で頼める品目の数の上限。 */
export const REQUEST_ITEMS_MAX = 50;

/**
 * POST /api/g/:groupId/requests の body。to は頼む相手の user id で、null は「みんな」。
 * 一言は前後の空白を取り、空なら付けない。
 */
export const createRequestSchema = z
  .object({
    itemIds: z
      .array(z.uuid())
      .min(1)
      .max(REQUEST_ITEMS_MAX)
      .refine((ids) => new Set(ids).size === ids.length),
    to: z.string().min(1).max(64).nullable(),
    message: z
      .string()
      .trim()
      .max(REQUEST_MESSAGE_MAX)
      .optional()
      .transform((text) => text || undefined),
  })
  .strict();

export type CreateRequest = z.infer<typeof createRequestSchema>;

/** POST /api/g/:groupId/requests/:requestId/cancel の body。removeItems は、まだ買っていない品目もリストから消すか。 */
export const cancelRequestSchema = z.object({ removeItems: z.boolean() }).strict();
