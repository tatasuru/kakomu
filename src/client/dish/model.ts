import { buyAmount } from "../../shared/dish";
import type { BulkAddRequest, Ingredient, RecentPurchase } from "../../shared/dish";
import { nameKey } from "../../shared/normalize";
import { OTHER_STORE_NAME } from "../../shared/stores";
import { jstDay } from "../../shared/time";
import { formatQuantity } from "../list/model";

/** useObject が流してくる途中の1品。どの項目もまだ届いていないことがある。 */
export type PartialIngredient = { [K in keyof Ingredient]?: Ingredient[K] | undefined };

/** 材料を選ぶ画面(B3)の1行。index は AI が返した並びの位置で、選んだかどうかの鍵にする。 */
export type PickRow = {
  index: number;
  name: string;
  kind: Ingredient["kind"];
  /** 料理に使う量(「大さじ2」)。まだ届いていなければ空。 */
  amount: string;
  /** 買う数と単位(「1本」)。まだ届いていなければ空。 */
  buy: string;
  /** はじめにチェックを付けるか(設計 §8.2)。材料は付け、調味料と最近買ったものは外す。 */
  checkedAtFirst: boolean;
  /** 行に添える文(F-6.3・F-6.4)。 */
  notes: Array<string>;
};

/**
 * 届いた品を、材料を選ぶ画面の行にする。名前と種類(材料か調味料か)が届くまでは出さない。
 * 種類の前に出すと、届いたときに材料から調味料へ行が移るため。
 */
export function pickRows(
  ingredients: ReadonlyArray<PartialIngredient | undefined>,
  purchases: ReadonlyArray<RecentPurchase>,
): Array<PickRow> {
  const purchasedAt = new Map(purchases.map((p) => [p.nameKey, p.purchasedAt]));
  return ingredients.flatMap((ingredient, index) => {
    const name = ingredient?.name?.trim();
    const kind = ingredient?.kind;
    if (!ingredient || !name || !kind) {
      return [];
    }
    const bought = purchasedAt.get(nameKey(name));
    const notes = [
      ...(bought === undefined ? [] : [purchaseNote(bought, kind)]),
      ...(ingredient.optional ? ["なくても作れます"] : []),
    ];
    const { buyQuantity, buyUnit } = ingredient;
    return [
      {
        index,
        name,
        kind,
        amount: ingredient.amount ?? "",
        buy:
          buyQuantity === undefined || buyUnit === undefined
            ? ""
            : formatBuy({ buyQuantity, buyUnit }),
        checkedAtFirst: kind === "ingredient" && bought === undefined,
        notes,
      },
    ];
  });
}

function formatBuy(ingredient: Pick<Ingredient, "buyQuantity" | "buyUnit">): string {
  const { quantity, unit } = buyAmount(ingredient);
  return formatQuantity(quantity, unit);
}

/** 「12月1日 購入・残ってるかも」(F-6.3)。調味料は「家にあるかも」(キャンバス B3)。 */
function purchaseNote(purchasedAt: number, kind: Ingredient["kind"]): string {
  const [, month, day] = jstDay(purchasedAt).split("-").map(Number);
  return `${month}月${day}日 購入・${kind === "seasoning" ? "家にあるかも" : "残ってるかも"}`;
}

/** 選んだかどうか。人が押した行はその値、押していない行ははじめの値。 */
export function isPicked(row: PickRow, toggled: ReadonlyMap<number, boolean>): boolean {
  return toggled.get(row.index) ?? row.checkedAtFirst;
}

/**
 * 「リストに追加」で送る body(F-6.6)。選んだ行を、返事の並びのまま送る。品目の id は行の位置ごとに
 * 呼ぶ側が決めたものを使う(送り直しで同じ id になるように)。売り場の名前は id に戻し、「その他」と一覧に無い名前は null。
 */
export function bulkRequest({
  id,
  itemIds,
  dishName,
  servings,
  ingredients,
  picked,
  stores,
}: {
  id: string;
  itemIds: ReadonlyArray<string>;
  dishName: string;
  servings: number;
  ingredients: ReadonlyArray<Ingredient>;
  picked: ReadonlySet<number>;
  stores: ReadonlyArray<{ id: string; name: string }>;
}): BulkAddRequest {
  const items = ingredients.flatMap((ingredient, index) => {
    const itemId = itemIds[index];
    if (!picked.has(index) || !itemId) {
      return [];
    }
    const store =
      ingredient.store === OTHER_STORE_NAME
        ? undefined
        : stores.find((s) => s.name === ingredient.store);
    return [
      {
        id: itemId,
        // 品目名の上限(40文字)を超える名前は切る。AI の返事は長さを縛っていない。
        name: ingredient.name.trim().slice(0, 40),
        ...buyAmount(ingredient),
        storeId: store?.id ?? null,
      },
    ];
  });
  return { id, dishName, servings, items };
}
