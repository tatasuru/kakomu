import { itemMemoryTable, itemTable, storeTable } from "@schema";
import { db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MAX_STORES } from "../shared/stores";
import type { SaveStoresRequest } from "../shared/schemas";
import { listStores, saveStores as saveStoresRequest } from "./stores";
import { insertGroup, resetGroupRows } from "./testing/groupRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

const NOW = Date.parse("2026-12-03T03:00:00Z");

async function insertStores(groupId: string, names: Array<string>): Promise<Array<string>> {
  const ids = names.map(() => crypto.randomUUID());
  await db.insert(storeTable).values(
    names.map((name, position) => ({
      id: ids[position] ?? "",
      groupId,
      name,
      kind: null,
      position,
      visible: true,
      createdAt: NOW,
    })),
  );
  return ids;
}

const saveStores = (
  groupId: string,
  stores: SaveStoresRequest["stores"],
  now: number,
  deletedIds: Array<string> = [],
) => saveStoresRequest(groupId, { stores, deletedIds }, now);

const names = async (groupId: string) => (await listStores(groupId)).map((store) => store.name);

let ids: Array<string>;

beforeEach(async () => {
  await resetGroupRows();
  await insertGroup("home", "tatsu");
  await insertGroup("others", "other");
  ids = await insertStores("home", ["スーパー", "ドラッグストア", "ネット通販"]);
});

const [a, b, c] = [0, 1, 2];

describe("saveStores", () => {
  it("送った順に並べ、名前と表示を変え、id の無い行を足す", async () => {
    const sent = [
      { id: ids[c], name: "通販", visible: true },
      { id: ids[a], name: "スーパー", visible: false },
      { name: "八百屋", visible: true },
      { id: ids[b], name: "ドラッグストア", visible: true },
    ];

    expect(await saveStores("home", sent, NOW)).toMatchObject({ ok: true, stores: sent });
    expect(await names("home")).toEqual(["通販", "スーパー", "八百屋", "ドラッグストア"]);
  });

  it("2つの売り場の名前を入れ替えられる", async () => {
    const result = await saveStores(
      "home",
      [
        { id: ids[a], name: "ドラッグストア", visible: true },
        { id: ids[b], name: "スーパー", visible: true },
        { id: ids[c], name: "ネット通販", visible: true },
      ],
      NOW,
    );

    expect(result.ok).toBe(true);
    expect(await names("home")).toEqual(["ドラッグストア", "スーパー", "ネット通販"]);
  });

  it("ほかのグループの売り場の id を渡すと断り、どの行も書き換えない", async () => {
    const [othersId] = await insertStores("others", ["コストコ"]);

    const result = await saveStores(
      "home",
      [
        { id: ids[a], name: "変えた", visible: true },
        { id: othersId, name: "取った", visible: true },
      ],
      NOW,
    );

    expect(result).toEqual({ ok: false, reason: "unknown_store" });
    expect(await names("home")).toEqual(["スーパー", "ドラッグストア", "ネット通販"]);
    expect(await names("others")).toEqual(["コストコ"]);
  });

  it("同時に足されて9つ目になる保存は、batch ごと断る", async () => {
    const mine = ids.map((id, i) => ({
      id,
      name: ["スーパー", "ドラッグストア", "ネット通販"][i] ?? "",
      visible: true,
    }));
    const adding = (prefix: string) =>
      saveStores(
        "home",
        [
          ...mine,
          ...Array.from({ length: MAX_STORES - mine.length }, (_, i) => ({
            name: `${prefix}${i}`,
            visible: true,
          })),
        ],
        NOW,
      );

    const results = await Promise.all([adding("あ"), adding("い")]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, reason: "store_limit" });
    expect(await listStores("home")).toHaveLength(MAX_STORES);
  });

  it("同時に同じ名前が付けられたら、後の保存を断る", async () => {
    const results = await Promise.all([
      saveStores("home", [{ name: "八百屋", visible: true }], NOW),
      saveStores("home", [{ id: ids[a], name: "八百屋", visible: true }], NOW),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, reason: "duplicate_name" });
    expect((await names("home")).filter((name) => name === "八百屋")).toHaveLength(1);
  });

  it("deletedIds の行を消し、送らなかった行は残す", async () => {
    const [added] = await insertStores("home", ["八百屋"]);

    const result = await saveStores(
      "home",
      [{ id: ids[c], name: "ネット通販", visible: true }],
      NOW,
      [ids[a] ?? "", ids[b] ?? ""],
    );

    expect(result.ok).toBe(true);
    expect((await listStores("home")).map((store) => store.id).sort()).toEqual(
      [ids[c], added].sort(),
    );
  });

  it("品目のある売り場を消すと、品目と覚えた品目の売り場が null になり、batch が通る", async () => {
    const item = (id: string, status: "to_buy" | "purchased", deletedAt: number | null) => ({
      id,
      groupId: "home",
      name: "牛乳",
      nameKey: "牛乳",
      quantity: 1,
      unit: "" as const,
      storeId: ids[a] ?? "",
      status,
      assignedBy: "dictionary" as const,
      addedAt: NOW,
      deletedAt,
      updatedAt: NOW,
    });
    await db
      .insert(itemTable)
      .values([
        item("i1", "to_buy", null),
        item("i2", "purchased", null),
        item("i3", "to_buy", NOW),
      ]);
    await db.insert(itemMemoryTable).values({
      groupId: "home",
      nameKey: "牛乳",
      displayName: "牛乳",
      storeId: ids[a] ?? "",
      quantity: 1,
      unit: "",
      source: "user",
      useCount: 1,
      lastUsedAt: NOW,
    });

    const result = await saveStores(
      "home",
      [
        { id: ids[b], name: "ドラッグストア", visible: true },
        { id: ids[c], name: "ネット通販", visible: true },
      ],
      NOW + 1,
      [ids[a] ?? ""],
    );

    expect(result.ok).toBe(true);
    const items = await db
      .select({ storeId: itemTable.storeId, updatedAt: itemTable.updatedAt })
      .from(itemTable);
    expect(items).toEqual(Array.from({ length: 3 }, () => ({ storeId: null, updatedAt: NOW + 1 })));
    const memory = await db.select({ storeId: itemMemoryTable.storeId }).from(itemMemoryTable);
    expect(memory).toEqual([{ storeId: null }]);
  });

  it("消した数だけ、8つの中で足せる", async () => {
    const result = await saveStores(
      "home",
      [
        { id: ids[c], name: "ネット通販", visible: true },
        ...Array.from({ length: MAX_STORES - 1 }, (_, i) => ({ name: `足す${i}`, visible: true })),
      ],
      NOW,
      [ids[a] ?? "", ids[b] ?? ""],
    );

    expect(result.ok).toBe(true);
    expect(await listStores("home")).toHaveLength(MAX_STORES);
  });

  it("ほかのグループの売り場の id を deletedIds に入れると断り、どの行も消さない", async () => {
    const [othersId] = await insertStores("others", ["コストコ"]);

    const result = await saveStores(
      "home",
      [{ id: ids[a], name: "スーパー", visible: true }],
      NOW,
      [othersId ?? ""],
    );

    expect(result).toEqual({ ok: false, reason: "unknown_store" });
    expect(await names("others")).toEqual(["コストコ"]);
  });

  it("同時に消し合って表示中の売り場が無くなる保存は、batch ごと断る", async () => {
    const results = await Promise.all([
      saveStores("home", [{ id: ids[a], name: "スーパー", visible: true }], NOW, [
        ids[b] ?? "",
        ids[c] ?? "",
      ]),
      saveStores("home", [{ id: ids[b], name: "ドラッグストア", visible: true }], NOW, [
        ids[a] ?? "",
      ]),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, reason: "no_visible_store" });
    expect((await listStores("home")).filter((store) => store.visible)).not.toHaveLength(0);
  });
});

/** 売り場の名前ごとの kind。 */
const kinds = async () =>
  Object.fromEntries((await listStores("home")).map((store) => [store.name, store.kind]));

describe("saveStores の kind", () => {
  beforeEach(async () => {
    await db
      .update(storeTable)
      .set({ kind: "supermarket" })
      .where(eq(storeTable.id, ids[a] ?? ""));
  });

  it("消した初期の売り場を同じ名前で足し直すと、kind が戻る", async () => {
    const result = await saveStores(
      "home",
      [
        { id: ids[b], name: "ドラッグストア", visible: true },
        { name: "スーパー", visible: true },
        { name: "八百屋", visible: true },
      ],
      NOW,
      [ids[a] ?? ""],
    );

    expect(result.ok).toBe(true);
    expect(await kinds()).toMatchObject({ スーパー: "supermarket", 八百屋: null });
  });

  it("同じ kind の売り場が残っていれば、足した行の kind は null", async () => {
    const result = await saveStores(
      "home",
      [
        { id: ids[a], name: "イオン", visible: true },
        { name: "スーパー", visible: true },
      ],
      NOW,
    );

    expect(result.ok).toBe(true);
    expect(await kinds()).toMatchObject({ イオン: "supermarket", スーパー: null });
  });

  it("送った kind にする。同じ種類の売り場が2つになってもよい", async () => {
    const sent = [
      { id: ids[a], name: "スーパー", kind: "supermarket", visible: true },
      { id: ids[b], name: "ドラッグストア", kind: null, visible: true },
      { name: "コストコ", kind: "supermarket", visible: true },
      { id: ids[c], name: "ネット通販", kind: "online", visible: true },
    ] as const;

    expect(await saveStores("home", [...sent], NOW)).toMatchObject({ ok: true, stores: sent });
  });
});
