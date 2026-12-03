import type { Item, ItemMemory } from "../../shared/items";
import { LEFT_MEMBER_NAME, RECENTLY_BOUGHT_LIMIT } from "../../shared/log";
import type { LogItem } from "../../shared/log";
import { nameKey } from "../../shared/normalize";
import {
  FALLBACK_PLACEMENT,
  addedAmount,
  knownPlacement,
  shownStoreId,
} from "../../shared/placement";
import type { PlacementStore } from "../../shared/placement";
import type { AddItemRequest } from "../../shared/schemas";
import { OTHER_STORE_NAME } from "../../shared/stores";
import type { StoreKind } from "../../shared/stores";
import { QUANTITY_MAX, quantityStep } from "../../shared/units";
import type { Unit } from "../../shared/units";

/** リストの画面が持つ売り場。loader が並べる順(position 順)で渡す。非表示の売り場も入る。 */
export type ListStore = PlacementStore & { name: string };

/** 買うものの、売り場ごとのまとまり(設計 §6.1)。storeId が null なら「その他」。 */
export type StoreGroup = {
  storeId: string | null;
  name: string;
  kind: StoreKind | null;
  items: Array<Item>;
};

const byAdded = (a: Item, b: Item) => a.addedAt - b.addedAt || a.id.localeCompare(b.id);

/**
 * 買うものを売り場ごとにまとめる(F-3.4)。表示中の売り場を並べる順に、「その他」を最後に置く。
 * 非表示の売り場と、グループに無い売り場の品目は「その他」に入る。売り場の中は追加した順。品目の無いまとまりは出さない。
 */
export function groupToBuy(
  items: ReadonlyArray<Item>,
  stores: ReadonlyArray<ListStore>,
): Array<StoreGroup> {
  const toBuy = items.filter((item) => item.status === "to_buy").sort(byAdded);
  const groups: Array<StoreGroup> = [
    ...stores.flatMap(({ id, name, kind, visible }) =>
      visible ? [{ storeId: id, name, kind, items: [] as Array<Item> }] : [],
    ),
    { storeId: null, name: OTHER_STORE_NAME, kind: null, items: [] },
  ];
  for (const item of toBuy) {
    const storeId = shownStoreId(item.storeId, stores);
    groups.find((group) => group.storeId === storeId)?.items.push(item);
  }
  return groups.filter((group) => group.items.length > 0);
}

/** 初期の売り場の英字の見出し(キャンバス B1)。名前を変えても種類が残るので、種類で決める。 */
const STORE_KIND_EN = {
  supermarket: "SUPERMARKET",
  drugstore: "DRUGSTORE",
  hundred_yen: "100 YEN SHOP",
  home_center: "HOME CENTER",
  online: "ONLINE",
} satisfies Record<StoreKind, string>;

/** まとまりの英字の見出し。自分で足した売り場には無い(英字の名前を持たないため)。 */
export function storeHeadingEn(group: Pick<StoreGroup, "storeId" | "kind">): string | null {
  if (group.storeId === null) {
    return "OTHERS";
  }
  return group.kind ? STORE_KIND_EN[group.kind] : null;
}

/** 購入済みのタブの品目(F-3.6)。新しく買った順。 */
export function purchasedItems(items: ReadonlyArray<Item>): Array<Item> {
  return items
    .filter((item) => item.status === "purchased")
    .sort((a, b) => (b.purchasedAt ?? 0) - (a.purchasedAt ?? 0) || a.id.localeCompare(b.id));
}

/** 最近買ったもの(F-8.2)の1行。`buyer` は買った人の表示名で、分からなければ null(出さない)。 */
export type RecentItem = Omit<LogItem, "purchasedBy"> & { buyer: string | null };

/**
 * PC の右の列の最近買ったもの(F-8.2)。loader が読んだ新しい10件に、画面の品目(今日の分)を重ねる。
 * 画面の品目はその場の状態を正とするので、いま買ったものはすぐ出て、買うものに戻したものは消える。
 * 買った人は、自分(返事を待つ間は null)なら自分の表示名、loader の行にあればその名前。
 * 画面を開いた後にほかのメンバーが買ったものは、名前を持たないので null にする。
 */
export function recentlyBought(
  items: ReadonlyArray<Item>,
  loaded: ReadonlyArray<LogItem>,
  me: { id: string; name: string | null },
): Array<RecentItem> {
  const onScreen = new Set(items.map((item) => item.id));
  const loadedBuyer = new Map(loaded.map((row) => [row.id, row.purchasedBy ?? LEFT_MEMBER_NAME]));
  const bought = purchasedItems(items).flatMap(
    ({ id, name, quantity, unit, purchasedAt, purchasedBy }) =>
      purchasedAt === null
        ? []
        : [
            {
              id,
              name,
              quantity,
              unit,
              purchasedAt,
              buyer:
                purchasedBy === null || purchasedBy === me.id
                  ? me.name
                  : (loadedBuyer.get(id) ?? null),
            },
          ],
  );
  const earlier = loaded.flatMap(({ purchasedBy, ...row }) =>
    onScreen.has(row.id) ? [] : [{ ...row, buyer: purchasedBy ?? LEFT_MEMBER_NAME }],
  );
  return [...bought, ...earlier]
    .sort((a, b) => b.purchasedAt - a.purchasedAt || a.id.localeCompare(b.id))
    .slice(0, RECENTLY_BOUGHT_LIMIT);
}

/** 品目を出している売り場の名前。非表示の売り場とグループに無い売り場は「その他」。 */
export function shownStoreName(item: Item, stores: ReadonlyArray<ListStore>): string {
  const storeId = shownStoreId(item.storeId, stores);
  return stores.find((store) => store.id === storeId)?.name ?? OTHER_STORE_NAME;
}

/**
 * AI が売り場を決めたときに、追加した本人に出す文言(F-5.4)。出さないときは null。
 * まとめた行(返事の id が要求の id と違う)は前の追加の判定のままなので出さない。
 */
export function aiPlacementMessage(
  requestId: string,
  saved: Item | undefined,
  stores: ReadonlyArray<ListStore>,
): string | null {
  if (saved?.id !== requestId || saved.assignedBy !== "ai") {
    return null;
  }
  return `「${saved.name}」はAIが判定:${shownStoreName(saved, stores)}`;
}

/** 品目の編集のうち、シートに出す部分。「…」のメニュー(ItemActions)から選ぶ。 */
export type ItemEditorSection = "quantity" | "move";

/** 品目を移せる先(F-3.8)。表示中の売り場と「その他」のうち、いま出している所を除く。 */
export function moveTargets(
  item: Item,
  stores: ReadonlyArray<ListStore>,
): Array<{ storeId: string | null; name: string }> {
  const current = shownStoreId(item.storeId, stores);
  return [
    ...stores.flatMap(({ id, name, visible }) => (visible ? [{ storeId: id, name }] : [])),
    { storeId: null, name: OTHER_STORE_NAME },
  ].filter((target) => target.storeId !== current);
}

/** 数量の表示。「200g」「3個」。単位が「なし」なら数だけ。 */
export function formatQuantity(quantity: number, unit: Unit): string {
  return `${quantity}${unit}`;
}

/**
 * 単位を替えたときの数(F-4.5)。増減の幅が同じ単位どうし(個→本、kg→L)は数を残す。
 * 幅が変わるとき(個→g)は、その単位の1回分にする。「3個」を g にして「3g」にしないため。
 */
export function quantityForUnit(quantity: number, from: Unit, to: Unit): number {
  const step = quantityStep(to);
  if (quantityStep(from) === step) {
    return quantity;
  }
  return Math.max(step, 1);
}

export type AddPrediction = {
  /** 画面に出す行。新しい行(id は要求の id)か、まとめる先の行に数を足したもの。 */
  row: Item;
  merged: boolean;
  /** 足した数。まとめた追加を取り消すとき、この分を引く(設計 §6.6)。 */
  added: number;
};

/**
 * 追加した瞬間に出す行を決める(設計 §6.5・§6.6)。売り場・数・単位は覚えた品目と辞書から決め、
 * どちらにも無ければ「その他」に出す(AI の結果は返事で上書きする)。
 * 同じ品目・同じ単位の買うものがあれば、サーバーと同じくその行に数を足す(F-4.4)。
 */
export function predictAdd(
  request: AddItemRequest,
  context: {
    items: ReadonlyArray<Item>;
    memory: ReadonlyArray<ItemMemory>;
    stores: ReadonlyArray<ListStore>;
    now: number;
  },
): AddPrediction {
  const key = nameKey(request.name);
  const memory = context.memory.find((entry) => entry.nameKey === key);
  const placement = knownPlacement(key, memory, context.stores) ?? FALLBACK_PLACEMENT;
  const { quantity, unit } = addedAmount(request, placement);
  const same = context.items
    .filter((item) => item.status === "to_buy" && item.nameKey === key && item.unit === unit)
    .sort(byAdded)[0];
  if (same) {
    const row = {
      ...same,
      quantity: Math.min(same.quantity + quantity, QUANTITY_MAX),
      updatedAt: context.now,
    };
    return { row, merged: true, added: quantity };
  }
  const row: Item = {
    id: request.id,
    name: request.name,
    nameKey: key,
    quantity,
    unit,
    storeId: placement.storeId,
    status: "to_buy",
    dishName: null,
    assignedBy: placement.assignedBy,
    addedBy: null,
    addedAt: context.now,
    purchasedBy: null,
    purchasedAt: null,
    deletedAt: null,
    updatedAt: context.now,
  };
  return { row, merged: false, added: quantity };
}
