import { DICTIONARY } from "../../dictionary/data";
import type { Item, ItemMemory, PurchaseCount } from "../../shared/items";
import { dictionaryEntry, foldName, nameKey } from "../../shared/normalize";
import { knownPlacement, shownStoreId } from "../../shared/placement";
import type { Amount } from "../../shared/placement";
import { OTHER_STORE_NAME } from "../../shared/stores";
import type { ListStore } from "./model";

/** 候補の数の上限(設計 §6.7)。 */
export const SUGGESTION_LIMIT = 8;

/** 候補の元。どれも loader から来るので、打つたびに通信しない。 */
export type SuggestSource = {
  memory: ReadonlyArray<ItemMemory>;
  purchases: ReadonlyArray<PurchaseCount>;
  items: ReadonlyArray<Item>;
  stores: ReadonlyArray<ListStore>;
};

/** 候補の1つ。押すと name で追加する。売り場・数・単位は追加の処理が覚えた品目と辞書で決める。 */
export type Suggestion = {
  key: string;
  name: string;
  /** 1回の追加で入る数と単位。覚えた品目にも辞書にも無い(AI が決める)なら null。 */
  amount: Amount | null;
  /** 入る売り場の名前。amount と同じく、決まっていなければ null。 */
  storeName: string | null;
  /** いま買うものに入っている。「リストにあり」と出し、押すとその行に数を足す(F-4.4)。 */
  inList: boolean;
};

type Candidate = {
  key: string;
  name: string;
  /** 追加した回数(覚えた品目)と、直近に買った回数のうち多いほう。辞書だけの品目は 0。 */
  count: number;
  last: number;
  memory: ItemMemory | undefined;
};

/** 覚えた品目と直近に買った品目を、nameKey ごとに1つにする。 */
function knownCandidates(source: SuggestSource): Map<string, Candidate> {
  const byKey = new Map<string, Candidate>();
  for (const memory of source.memory) {
    const { nameKey: key, displayName: name, useCount: count, lastUsedAt: last } = memory;
    byKey.set(key, { key, name, count, last, memory });
  }
  for (const purchase of source.purchases) {
    const known = byKey.get(purchase.nameKey);
    byKey.set(purchase.nameKey, {
      key: purchase.nameKey,
      name: known?.name ?? purchase.name,
      count: Math.max(known?.count ?? 0, purchase.count),
      last: Math.max(known?.last ?? 0, purchase.lastPurchasedAt),
      memory: known?.memory,
    });
  }
  return byKey;
}

const byFrequency = (a: Candidate, b: Candidate) => b.count - a.count || b.last - a.last;

/** 前方一致は 0、部分一致は 1、当たらなければ null。辞書の品目は別の書き方(読み)でも当てる。 */
function matchRank(candidate: Candidate, queries: ReadonlyArray<string>): 0 | 1 | null {
  const forms = [candidate.key, ...(dictionaryEntry(candidate.key)?.readings.map(foldName) ?? [])];
  if (forms.some((form) => queries.some((query) => form.startsWith(query)))) {
    return 0;
  }
  if (forms.some((form) => queries.some((query) => form.includes(query)))) {
    return 1;
  }
  return null;
}

/**
 * 入力に合う候補(F-3.2・設計 §6.7)。最大8件。
 *
 * - 何も打っていなければ「よく買うもの」: 覚えた品目と直近に買った品目を、回数の多い順・最近の順に。
 *   いま買うものに入っている品目は除く。
 * - 打っていれば、覚えた品目・直近に買った品目・辞書を nameKey で比べ、前方一致 → 部分一致の順。
 *   同じなら回数の多い順・最近の順で、辞書だけの品目は後ろ。いま買うものに入っている品目も出し、inList にする。
 */
export function suggestItems(query: string, source: SuggestSource): Array<Suggestion> {
  const known = knownCandidates(source);
  const inList = new Set(
    source.items.flatMap((item) => (item.status === "to_buy" ? [item.nameKey] : [])),
  );
  const queries = [...new Set([foldName(query), nameKey(query)])].filter(Boolean);

  let picked: Array<Candidate>;
  if (queries.length === 0) {
    picked = [...known.values()].filter((c) => !inList.has(c.key)).sort(byFrequency);
  } else {
    const dictionaryOnly = DICTIONARY.flatMap((entry) => {
      const key = nameKey(entry.name);
      return known.has(key)
        ? []
        : [{ key, name: entry.name, count: 0, last: 0, memory: undefined }];
    });
    const prefix: Array<Candidate> = [];
    const partial: Array<Candidate> = [];
    for (const candidate of [...[...known.values()].sort(byFrequency), ...dictionaryOnly]) {
      const rank = matchRank(candidate, queries);
      if (rank !== null) {
        (rank === 0 ? prefix : partial).push(candidate);
      }
    }
    picked = [...prefix, ...partial];
  }

  return picked.slice(0, SUGGESTION_LIMIT).map(({ key, name, memory }) => {
    const placement = knownPlacement(key, memory, source.stores);
    const storeId = placement && shownStoreId(placement.storeId, source.stores);
    return {
      key,
      name,
      amount: placement && { quantity: placement.quantity, unit: placement.unit },
      storeName: placement
        ? (source.stores.find((store) => store.id === storeId)?.name ?? OTHER_STORE_NAME)
        : null,
      inList: inList.has(key),
    };
  });
}
