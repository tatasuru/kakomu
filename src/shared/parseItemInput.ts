import type { Unit } from "./units";
import { parseUnit } from "./units";

/**
 * 入力欄の文字列を読み取った結果(F-4.3)。数と単位は、入力に無ければ持たない。
 * そのときの数と単位は、覚えた品目か辞書の既定を使う(設計 §6.5)。
 */
export type ParsedItemInput = {
  name: string;
  quantity?: number;
  unit?: Unit;
};

/**
 * 名前・区切り・数・単位に分ける。名前は最短で取り、数は末尾にあるものだけを読む。
 * 区切りは空白か「×」「x」「*」。英字に続く x(「Box」)は名前の一部なので区切りにしない。
 */
const TRAILING_QUANTITY =
  /^(?<name>.*?)(?<separator>\s*(?<![A-Za-z])[×xXｘＸ*＊]\s*|\s*)(?<number>[0-9０-９]+(?:[.．][0-9０-９]+)?)\s*(?<unit>[^\s0-9０-９]*)$/u;

/**
 * 入力欄の文字列を名前・数・単位に分ける(設計 §6.4)。読むのは末尾の「数字+単位」か、
 * 「空白/×/x の後の数字」だけ。単位が一覧に無い語なら、数も含めて名前の一部とみなす。
 * 数は0.5刻みにそろえ、0 になるなら名前の一部とみなす。名前は入力どおりの表記で、前後の空白だけを取る。
 */
export function parseItemInput(text: string): ParsedItemInput {
  const trimmed = text.trim();
  const groups = TRAILING_QUANTITY.exec(trimmed)?.groups;
  if (!groups) {
    return { name: trimmed };
  }

  const name = (groups.name ?? "").trim();
  const quantity = Math.round(Number((groups.number ?? "").normalize("NFKC")) * 2) / 2;
  if (name === "" || quantity <= 0) {
    return { name: trimmed };
  }

  if (groups.unit) {
    const unit = parseUnit(groups.unit);
    return unit ? { name, quantity, unit } : { name: trimmed };
  }
  return groups.separator ? { name, quantity } : { name: trimmed };
}
