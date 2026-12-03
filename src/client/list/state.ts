import { shallowRef } from "vue";
import type { Item, ItemMemory, ItemStatus } from "../../shared/items";
import type { AddItemRequest, UpdateItemRequest } from "../../shared/schemas";
import type { Unit } from "../../shared/units";
import { predictAdd } from "./model";
import type { AddPrediction, ListStore } from "./model";

/** 品目の API(設計 §6.6)。どれも保存した品目の行を返し、失敗したら投げる。 */
export type ListApi = {
  add: (request: AddItemRequest) => Promise<Item>;
  update: (id: string, change: UpdateItemRequest) => Promise<Item>;
  remove: (id: string) => Promise<Item>;
  restore: (id: string) => Promise<Item>;
};

/** 取り消しのトースト(F-3.7)から呼ぶ。取り消しの操作は、さらに取り消すトーストを出さない。 */
export type Undo = () => void;

/** 追加の結果。トーストの文言は prediction から決める。 */
/** `done` は保存された品目。失敗したら undefined。 */
export type Added = { prediction: AddPrediction; undo: Undo; done: Promise<Item | undefined> };

/**
 * リストの品目と、楽観的更新(設計 §6.6)。
 *
 * - 操作は押した瞬間に `items` を書き換え、要求を裏で送る。返事が来たら、サーバーの行で上書きする。
 * - 失敗したら、その操作の前の行に戻して `onError` を呼ぶ。
 * - 同じ品目の要求は、押した順に1つずつ送る(購入済み→取り消しの2つが逆の順に届かないように)。
 * - 返事や失敗で行を書き換えるのは、その行にあとから別の操作をしていないときだけ。あとの操作の結果を、
 *   前の操作の返事で巻き戻さないため。
 * - サーバーの行(返事・ほかのメンバーの変更・読み直し)は、その行で受け取った中で updated_at が新しいほうを残す(設計 §7.3)。
 *   失敗して戻すのも、その間にほかのメンバーの変更が届いていないときだけ。
 */
export function createListState(
  initialItems: ReadonlyArray<Item>,
  /** 追加の行き先を決めるのに使う、いまの覚えた品目と売り場。 */
  context: () => { memory: ReadonlyArray<ItemMemory>; stores: ReadonlyArray<ListStore> },
  api: ListApi,
  onError: (error: unknown) => void,
) {
  const items = shallowRef<ReadonlyArray<Item>>(initialItems);
  /** 行ごとの、最後にした操作の番号。返事を当ててよいかを決める。 */
  const versions = new Map<string, number>();
  /** 行ごとの、送っている要求の列。 */
  const queues = new Map<string, Promise<unknown>>();
  let clock = 0;
  /** 行ごとの、受け取ったサーバーの行の updated_at。 */
  const serverTimes = new Map<string, number>();
  const remember = (rows: ReadonlyArray<Item>) =>
    rows.forEach((row) => serverTimes.set(row.id, row.updatedAt));
  remember(initialItems);

  /** 受け取ったサーバーの行が、その行で受け取った中でいちばん新しいか。新しければ覚える。 */
  function fresh(row: Item): boolean {
    if (row.updatedAt < (serverTimes.get(row.id) ?? -Infinity)) {
      return false;
    }
    serverTimes.set(row.id, row.updatedAt);
    return true;
  }

  const find = (id: string) => items.value.find((item) => item.id === id);

  function put(id: string, row: Item | null) {
    const rest = items.value.filter((item) => item.id !== id);
    items.value = row ? [...rest, row] : rest;
  }

  /** 返事の行を当てる。番号 version の操作より後に、その行を触っていなければ。 */
  function settle(id: string, version: number, row: Item | null) {
    if ((versions.get(id) ?? 0) <= version) {
      put(id, row);
    }
  }

  function touch(id: string, row: Item | null): number {
    put(id, row);
    clock += 1;
    versions.set(id, clock);
    return clock;
  }

  /** 前の要求が無ければすぐ送り、あれば前の要求が終わってから送る。 */
  function enqueue<T>(id: string, send: () => Promise<T>): Promise<T> {
    const previous = queues.get(id);
    const sent = previous ? previous.then(send) : send();
    const tail = sent.then(
      () => undefined,
      () => undefined,
    );
    queues.set(id, tail);
    void tail.then(() => {
      if (queues.get(id) === tail) {
        queues.delete(id);
      }
    });
    return sent;
  }

  /**
   * 1つの行を書き換えて要求を送る。返事の行を saved で画面の行にする(消したなら null)。
   * 失敗したら前の行に戻し、undefined を返す。
   */
  async function mutate(
    id: string,
    row: Item | null,
    send: () => Promise<Item>,
    saved: (item: Item) => Item | null = (item) => item,
  ): Promise<Item | undefined> {
    const before = find(id) ?? null;
    const seen = serverTimes.get(id);
    const version = touch(id, row);
    try {
      const item = await enqueue(id, send);
      if (fresh(item)) {
        settle(id, version, saved(item));
      }
      return item;
    } catch (error) {
      if (serverTimes.get(id) === seen) {
        settle(id, version, before);
      }
      onError(error);
      return undefined;
    }
  }

  function setStatus(id: string, status: ItemStatus): Undo | undefined {
    const item = find(id);
    if (!item || item.status === status) {
      return undefined;
    }
    const purchased = status === "purchased";
    const row = { ...item, status, purchasedAt: purchased ? Date.now() : null };
    void mutate(id, row, () => api.update(id, { status }));
    return () => setStatus(id, item.status);
  }

  function move(id: string, storeId: string | null): Undo | undefined {
    const item = find(id);
    if (!item) {
      return undefined;
    }
    void mutate(id, { ...item, storeId, assignedBy: "user" }, () => api.update(id, { storeId }));
    return () => move(id, item.storeId);
  }

  function setQuantity(id: string, quantity: number, unit: Unit): void {
    const item = find(id);
    if (item) {
      void mutate(id, { ...item, quantity, unit }, () => api.update(id, { quantity, unit }));
    }
  }

  function remove(id: string): Undo | undefined {
    const item = find(id);
    if (!item) {
      return undefined;
    }
    void mutate(
      id,
      null,
      () => api.remove(id),
      () => null,
    );
    return () => void mutate(id, item, () => api.restore(id));
  }

  /**
   * 品目を追加する(F-3.1・F-4)。まとめる先がある(F-4.4)かは predictAdd で決めて、その行を書き換える。
   * 要求は書き換えた行の列に入れ、追加の返事より前に、その行の次の操作を送らない。
   * 返事の行が予想と違えば(サーバーが別の行にまとめた・新しい行にした)、予想した行を元に戻してから返事の行を出す。
   */
  function add(request: AddItemRequest): Added {
    const prediction = predictAdd(request, { ...context(), items: items.value, now: Date.now() });
    const { row, added } = prediction;
    const before = find(row.id) ?? null;
    const seen = serverTimes.get(row.id);
    const version = touch(row.id, row);
    /** 予想した行を元に戻す。その間にほかのメンバーの変更が届いていたら、そちらを残す。 */
    const rollback = () => {
      if (serverTimes.get(row.id) === seen) {
        settle(row.id, version, before);
      }
    };
    const done = enqueue(row.id, () => api.add(request)).then(
      (saved) => {
        if (saved.id !== row.id) {
          rollback();
        }
        if (fresh(saved)) {
          settle(saved.id, version, saved);
        }
        return saved;
      },
      (error: unknown) => {
        rollback();
        onError(error);
        return undefined;
      },
    );
    // 新しい行なら消し、まとめた行なら足した分を引く(設計 §6.6)。引いて0以下になるなら消す。
    const undo = () =>
      void done.then((saved) => {
        const current = saved && find(saved.id);
        if (!current) {
          return;
        }
        const rest = current.quantity - added;
        if (saved.id === request.id || rest <= 0) {
          remove(saved.id);
        } else {
          setQuantity(saved.id, rest, current.unit);
        }
      });
    return { prediction, undo, done };
  }

  /** サーバーの今の品目に入れ替える(画面の読み直しのあと)。 */
  function reset(next: ReadonlyArray<Item>) {
    items.value = next;
    versions.clear();
    serverTimes.clear();
    remember(next);
  }

  /** ほかのメンバーの変更(設計 §7.2)を当てる。受け取った中で古い行は捨て、消した行は外す。 */
  function receive(rows: ReadonlyArray<Item>) {
    for (const row of rows) {
      if (fresh(row)) {
        put(row.id, row.deletedAt === null ? row : null);
      }
    }
  }

  return { items, add, setStatus, move, setQuantity, remove, reset, receive };
}

export type ListState = ReturnType<typeof createListState>;
