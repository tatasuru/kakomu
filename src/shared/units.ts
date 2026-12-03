/** 数える単位(設計 §6.4)。 */
export const COUNT_UNITS = [
  "個",
  "本",
  "袋",
  "パック",
  "枚",
  "束",
  "玉",
  "缶",
  "箱",
  "丁",
  "切れ",
  "尾",
  "株",
  "房",
  "ロール",
  "セット",
] as const;

/** 量る単位(設計 §6.4)。 */
export const MEASURE_UNITS = ["g", "ml", "kg", "L"] as const;

/** 単位の一覧。空文字は「なし」。item.unit・item_memory.unit・AI の返事の単位はこの中から選ぶ。 */
export const UNITS = ["", ...COUNT_UNITS, ...MEASURE_UNITS] as const;

export type Unit = (typeof UNITS)[number];

/** 数量の上限。設計に無いので、家族の買い物で困らない大きさにした。 */
export const QUANTITY_MAX = 9999;

/** ＋−で増減する量(F-4.6)。g・ml は100、kg・L は0.5、数える単位と「なし」は1。 */
export function quantityStep(unit: Unit): number {
  switch (unit) {
    case "g":
    case "ml":
      return 100;
    case "kg":
    case "L":
      return 0.5;
    default:
      return 1;
  }
}

/**
 * ＋−を押した後の数。0 以下になるなら null を返す。数を0にする操作は削除なので(設計 §6.4)、
 * 画面は null のときに減らさず、削除にするか「−」を押せなくする。上限を超える分は上限で止める。
 */
export function stepQuantity(quantity: number, unit: Unit, direction: 1 | -1): number | null {
  const next = quantity + quantityStep(unit) * direction;
  if (next <= 0) {
    return null;
  }
  return Math.min(next, QUANTITY_MAX);
}

const UNIT_BY_INPUT: ReadonlyMap<string, Unit> = new Map(
  UNITS.flatMap((unit) => (unit === "" ? [] : [[unit.toLowerCase(), unit] as const])),
);

/**
 * 入力の語を単位にする。全角・半角をそろえ、英字の大文字・小文字は問わない(「ｇ」「G」→ g、「l」→ L)。
 * 一覧に無い語は null。
 */
export function parseUnit(text: string): Unit | null {
  return UNIT_BY_INPUT.get(text.normalize("NFKC").toLowerCase()) ?? null;
}
