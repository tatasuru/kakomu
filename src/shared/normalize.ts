import { DICTIONARY } from "../dictionary/data";
import type { DictionaryEntry } from "../dictionary/data";

/** カタカナ(ァ〜ヶ、ヽヾ)とひらがなのコードポイントの差。 */
const KATAKANA_TO_HIRAGANA = 0x60;

/** 設計 §6.2 の 1〜3: NFKC で全角・半角をそろえ、カタカナをひらがなに、空白を除き、英字を小文字にする。 */
export function foldName(name: string): string {
  return name
    .normalize("NFKC")
    .replaceAll(/[ァ-ヶヽヾ]/g, (char) =>
      String.fromCodePoint((char.codePointAt(0) ?? 0) - KATAKANA_TO_HIRAGANA),
    )
    .replaceAll(/\s/g, "")
    .toLowerCase();
}

/** 辞書の見出しと別の書き方をそろえた形から、見出しの nameKey へ。 */
const DICTIONARY_KEYS: ReadonlyMap<string, string> = new Map(
  DICTIONARY.flatMap((entry) => {
    const key = foldName(entry.name);
    return [entry.name, ...entry.readings].map((form) => [foldName(form), key] as const);
  }),
);

/**
 * 品目名を、同じ品目かを比べるためのキーにする(設計 §6.2)。item.name_key・item_memory.name_key に入れる。
 * 全角半角・カタカナひらがな・空白・英字の大小の違いをそろえ、辞書の見出しか別の書き方に一致したら
 * 見出しのキーに置き換える。「ぎゅうにゅう」は「牛乳」と同じキーになり、「低脂肪乳」は別のキーになる。
 */
export function nameKey(name: string): string {
  const folded = foldName(name);
  return DICTIONARY_KEYS.get(folded) ?? folded;
}

/** 見出しの nameKey から、辞書の1品へ。 */
const DICTIONARY_ENTRIES: ReadonlyMap<string, DictionaryEntry> = new Map(
  DICTIONARY.map((entry) => [foldName(entry.name), entry] as const),
);

/** nameKey が辞書の品目なら、その1品(設計 §6.3)。別の書き方は nameKey が見出しのキーにそろえてある。 */
export function dictionaryEntry(key: string): DictionaryEntry | undefined {
  return DICTIONARY_ENTRIES.get(key);
}
