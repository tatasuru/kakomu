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
