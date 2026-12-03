import { describe, expect, it, vi } from "vite-plus/test";
import type { Item } from "../../shared/items";
import type { ListStore } from "./model";
import { createListState } from "./state";
import type { ListApi } from "./state";

const NOW = Date.parse("2026-12-03T03:00:00Z");
const STORES: Array<ListStore> = [
  { id: "super", name: "スーパー", kind: "supermarket", visible: true },
  { id: "drug", name: "ドラッグストア", kind: "drugstore", visible: true },
];

function item(overrides: Partial<Item> & Pick<Item, "id">): Item {
  return {
    name: overrides.id,
    nameKey: overrides.id,
    quantity: 1,
    unit: "",
    storeId: "super",
    status: "to_buy",
    dishName: null,
    assignedBy: "user",
    addedBy: "tatsu",
    addedAt: NOW,
    purchasedBy: null,
    purchasedAt: null,
    deletedAt: null,
    updatedAt: NOW,
    ...overrides,
  };
}

/** 要求を止めておき、テストが1つずつ返事か失敗を返す API。 */
function pendingApi() {
  const calls: Array<{
    method: keyof ListApi;
    args: Array<unknown>;
    resolve: (item: Item) => void;
    reject: (error: unknown) => void;
  }> = [];
  const record =
    (method: keyof ListApi) =>
    (...args: Array<unknown>) =>
      new Promise<Item>((resolve, reject) => {
        calls.push({ method, args, resolve, reject });
      });
  const api: ListApi = {
    add: record("add"),
    update: record("update"),
    remove: record("remove"),
    restore: record("restore"),
  };
  return { api, calls };
}

/** 送った要求の処理(then)を終わらせる。 */
const flush = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

function setup(items: Array<Item>) {
  const { api, calls } = pendingApi();
  const onError = vi.fn();
  const state = createListState(items, () => ({ memory: [], stores: STORES }), api, onError);
  const row = (id: string) => state.items.value.find((i) => i.id === id);
  return { state, calls, onError, row };
}

describe("楽観的更新", () => {
  it("押した瞬間に行が変わり、返事が来るとサーバーの行で上書きする", async () => {
    const { state, calls, row } = setup([item({ id: "milk" })]);
    state.setStatus("milk", "purchased");
    expect(row("milk")?.status).toBe("purchased");
    expect(calls[0]).toMatchObject({ method: "update", args: ["milk", { status: "purchased" }] });

    calls[0]?.resolve(
      item({ id: "milk", status: "purchased", purchasedBy: "tatsu", purchasedAt: 1 }),
    );
    await flush();
    expect(row("milk")).toMatchObject({ purchasedBy: "tatsu", purchasedAt: 1 });
  });

  it("失敗したら前の行に戻し、onError を呼ぶ", async () => {
    const { state, calls, onError, row } = setup([item({ id: "milk" })]);
    state.move("milk", "drug");
    expect(row("milk")?.storeId).toBe("drug");

    const offline = new TypeError("Failed to fetch");
    calls[0]?.reject(offline);
    await flush();
    expect(row("milk")?.storeId).toBe("super");
    expect(onError).toHaveBeenCalledWith(offline);
  });

  it("同じ品目の要求は、前の返事が来てから次を送る", async () => {
    const { state, calls } = setup([item({ id: "milk" })]);
    const undo = state.setStatus("milk", "purchased");
    undo?.();
    await flush();
    expect(calls).toHaveLength(1);

    calls[0]?.resolve(item({ id: "milk", status: "purchased" }));
    await flush();
    expect(calls[1]).toMatchObject({ args: ["milk", { status: "to_buy" }] });
  });

  it("あとの操作をした行は、前の操作の返事や失敗で書き換えない", async () => {
    const { state, calls, row } = setup([item({ id: "milk" })]);
    const undo = state.setStatus("milk", "purchased");
    undo?.();
    expect(row("milk")?.status).toBe("to_buy");

    calls[0]?.reject(new TypeError("Failed to fetch"));
    await flush();
    expect(row("milk")?.status).toBe("to_buy");

    calls[1]?.resolve(item({ id: "milk", status: "to_buy", updatedAt: NOW + 1 }));
    await flush();
    expect(row("milk")).toMatchObject({ status: "to_buy", updatedAt: NOW + 1 });
  });

  it("消した行は、返事が来ても出さない。取り消すと元の行で戻し、restore を送る", async () => {
    const { state, calls, row } = setup([item({ id: "milk", quantity: 2 })]);
    const undo = state.remove("milk");
    expect(row("milk")).toBeUndefined();

    calls[0]?.resolve(item({ id: "milk", deletedAt: NOW }));
    await flush();
    expect(row("milk")).toBeUndefined();

    undo?.();
    expect(row("milk")?.quantity).toBe(2);
    await flush();
    expect(calls[1]).toMatchObject({ method: "restore", args: ["milk"] });
  });
});

describe("追加", () => {
  it("新しい行をすぐ出し、取り消すと返事を待ってから DELETE を送る", async () => {
    const { state, calls, row } = setup([]);
    const { prediction, undo } = state.add({ id: "new-id", name: "牛乳" });
    expect(prediction.merged).toBe(false);
    expect(row("new-id")).toMatchObject({ name: "牛乳", storeId: "super", unit: "本" });

    undo();
    await flush();
    expect(calls).toHaveLength(1);

    calls[0]?.resolve(item({ id: "new-id", name: "牛乳", unit: "本" }));
    await flush();
    expect(calls[1]).toMatchObject({ method: "remove", args: ["new-id"] });
    expect(row("new-id")).toBeUndefined();
  });

  it("同じ品目があれば、その行に足す。取り消すと足した分を引く", async () => {
    const milk = item({ id: "milk", name: "牛乳", nameKey: "牛乳", unit: "本", quantity: 1 });
    const { state, calls, row } = setup([milk]);
    const { undo } = state.add({ id: "new-id", name: "牛乳", multiplier: 2 });
    expect(row("milk")?.quantity).toBe(3);
    expect(row("new-id")).toBeUndefined();

    calls[0]?.resolve({ ...milk, quantity: 3 });
    await flush();
    undo();
    await flush();
    expect(calls[1]).toMatchObject({
      method: "update",
      args: ["milk", { quantity: 1, unit: "本" }],
    });
    expect(row("milk")?.quantity).toBe(1);
  });

  it("サーバーが別の行にまとめたら、出した行を消して返事の行を出す", async () => {
    const { state, calls, row } = setup([]);
    state.add({ id: "new-id", name: "牛乳" });
    calls[0]?.resolve(item({ id: "older", name: "牛乳", quantity: 2, unit: "本" }));
    await flush();
    expect(row("new-id")).toBeUndefined();
    expect(row("older")?.quantity).toBe(2);
  });

  it("追加に失敗したら、出した行を消す", async () => {
    const { state, calls, onError, row } = setup([]);
    state.add({ id: "new-id", name: "牛乳" });
    calls[0]?.reject(new TypeError("Failed to fetch"));
    await flush();
    expect(row("new-id")).toBeUndefined();
    expect(onError).toHaveBeenCalledOnce();
  });
});
