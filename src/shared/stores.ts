/** 初期の売り場の種類(設計 §5.1 の store.kind)。この順で並べる。 */
export const STORE_KINDS = [
  "supermarket",
  "drugstore",
  "hundred_yen",
  "home_center",
  "online",
] as const;

export type StoreKind = (typeof STORE_KINDS)[number];

/** 初期の売り場の名前。グループをつくるときの売り場の行と、画面の選択肢に使う。 */
export const STORE_KIND_NAMES = {
  supermarket: "スーパー",
  drugstore: "ドラッグストア",
  hundred_yen: "100円ショップ",
  home_center: "ホームセンター",
  online: "ネット通販",
} satisfies Record<StoreKind, string>;

/**
 * 名前が初期の売り場の名前と同じなら、その種類。消した初期の売り場を同じ名前で足し直したとき、
 * 種類を戻して辞書の振り分け(設計 §6.3)が当たるようにする。名前は完全に同じときだけ当てる。
 */
export function storeKindOfName(name: string): StoreKind | null {
  return STORE_KINDS.find((kind) => STORE_KIND_NAMES[kind] === name) ?? null;
}

/** 1つのグループの売り場の上限(F-5.2)。 */
export const MAX_STORES = 8;

/** どの売り場にも入らない品目の行き先(設計 §6.1)。売り場の名前には使えない(設計 §5.1)。 */
export const OTHER_STORE_NAME = "その他";
