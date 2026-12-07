import { z } from "zod";
import type { Amount } from "./placement";
import { itemNameSchema, quantitySchema, storeIdSchema, unitSchema } from "./schemas";
import { OTHER_STORE_NAME } from "./stores";
import { QUANTITY_MAX, UNITS } from "./units";

/** 料理名の長さ(設計 §8.2)。 */
export const DISH_NAME_MAX = 30;

/** 人数(F-6.1)。 */
export const SERVINGS_MIN = 1;
export const SERVINGS_MAX = 8;

/** まだ料理を入れたことがないグループの、はじめの人数。 */
export const DEFAULT_SERVINGS = 2;

/** 1回の料理からで出す・リストに入れる品目の上限(設計 §8.2)。 */
export const DISH_ITEMS_MAX = 25;

/** 料理名。前後の空白を取ってから数える。 */
export const dishNameSchema = z.string().trim().min(1).max(DISH_NAME_MAX);

export const servingsSchema = z.int().min(SERVINGS_MIN).max(SERVINGS_MAX);

/** POST /api/g/:groupId/dish の body。 */
export const dishRequestSchema = z
  .object({ dishName: dishNameSchema, servings: servingsSchema })
  .strict();

export type DishRequest = z.infer<typeof dishRequestSchema>;

export const INGREDIENT_KINDS = ["ingredient", "seasoning"] as const;

/**
 * AI に返させる形(設計 §8.2)。売り場はグループの表示中の売り場の名前と「その他」から選ばせる。
 * 画面の useObject も同じ形で受け取る。数の細かい条件(0.5刻みなど)はここでは縛らず、リストに入れるときに
 * buyAmount でそろえる。縛ると、1品の数が外れただけで全部が検証で落ちるため。
 */
export function dishOutputSchema(storeNames: ReadonlyArray<string>) {
  return z.object({
    ingredients: z
      .array(
        z.object({
          name: z.string(),
          amount: z.string(),
          buyQuantity: z.number(),
          buyUnit: z.enum(UNITS),
          store: z.enum([OTHER_STORE_NAME, ...storeNames]),
          kind: z.enum(INGREDIENT_KINDS),
          optional: z.boolean(),
        }),
      )
      .max(DISH_ITEMS_MAX),
  });
}

export type DishOutput = z.infer<ReturnType<typeof dishOutputSchema>>;

export type Ingredient = DishOutput["ingredients"][number];

/** 買う数を、リストの数の条件(0 より大きい・0.5刻み・上限まで)にそろえる。足りないより多めにする。 */
export function buyAmount(ingredient: Pick<Ingredient, "buyQuantity" | "buyUnit">): Amount {
  const rounded = Math.ceil(ingredient.buyQuantity * 2) / 2;
  const quantity = Number.isFinite(rounded) && rounded > 0 ? Math.min(rounded, QUANTITY_MAX) : 1;
  return { quantity, unit: ingredient.buyUnit };
}

/**
 * POST /api/g/:groupId/items/bulk の body(F-6.6)。画面が送るので、AI の返事と同じとは限らない。
 * 件数・各行の名前・数・単位・料理名をここで確かめ、売り場がグループのものかはサーバーが確かめる(設計 §8.2)。
 * id は画面がつくる。送り直しで二重に入れないため、品目ごとの id と、まとめての id(dish_log の id)を持つ。
 */
export const bulkAddRequestSchema = z
  .object({
    id: z.uuid(),
    dishName: dishNameSchema,
    servings: servingsSchema,
    items: z
      .array(
        z
          .object({
            id: z.uuid(),
            name: itemNameSchema,
            quantity: quantitySchema,
            unit: unitSchema,
            storeId: storeIdSchema.nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(DISH_ITEMS_MAX)
      .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
  })
  .strict();

export type BulkAddRequest = z.infer<typeof bulkAddRequestSchema>;

/** 最近つくった料理(F-6.7)。同じ料理名は、いちばん新しい1つにまとめる。id は dish_log の id で、レシピを開くのに使う。 */
export type RecentDish = { id: string; dishName: string; servings: number; createdAt: number };

/** 履歴の作った料理の1行(F-7.3)。料理からでリストに入れた1回分。`itemCount` はそのとき入れた品目の数。 */
export type CookedDish = RecentDish & { itemCount: number };

/** 最近買った品目(F-6.3)。nameKey ごとの、いちばん新しい購入の時刻。 */
export type RecentPurchase = { nameKey: string; purchasedAt: number };

/** 料理からの今月の残りの回数(F-6.8)。グループと本人の、少ないほう。 */
export type DishQuota = { remaining: number; limit: number };

/** 上限に当たったときの文言(設計 §8.4)。 */
export function dishLimitMessage(limit: number): string {
  return `今月の上限(${limit}回)に達しました。来月1日に戻ります`;
}

/** 材料を出せなかったときの文言(設計 §8.5)。 */
export const DISH_FAILED_MESSAGE = "材料を出せませんでした。もう一度お試しください";

/** 使い回した結果を返したときに付ける見出し。画面は、回数を減らさなかったことをこれで知る。 */
export const DISH_CACHE_HEADER = "x-dish-cache";
