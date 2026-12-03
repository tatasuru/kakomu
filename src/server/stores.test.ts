import { memberTable, organizationTable, userTable } from "@auth-schema";
import { storeTable } from "@schema";
import { db } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { MAX_STORES } from "../shared/stores";
import { listStores, saveStores } from "./stores";
import { insertGroup, insertUser } from "./testing/groupRows";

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

const names = async (groupId: string) => (await listStores(groupId)).map((store) => store.name);

let ids: Array<string>;

beforeEach(async () => {
  await db.delete(storeTable);
  await db.delete(memberTable);
  await db.delete(organizationTable);
  await db.delete(userTable);
  await insertUser("tatsu");
  await insertUser("other");
  await insertGroup("home", "tatsu");
  await insertGroup("others", "other");
  ids = await insertStores("home", ["スーパー", "ドラッグストア", "ネット通販"]);
});

const [a, b, c] = [0, 1, 2];

describe("saveStores", () => {
  it("送った順に並べ、名前と表示を変え、id の無い行を足す", async () => {
    const result = await saveStores(
      "home",
      [
        { id: ids[c], name: "通販", visible: true },
        { id: ids[a], name: "スーパー", visible: false },
        { name: "八百屋", visible: true },
        { id: ids[b], name: "ドラッグストア", visible: true },
      ],
      NOW,
    );

    expect(result).toMatchObject({
      ok: true,
      stores: [
        { id: ids[c], name: "通販", visible: true },
        { id: ids[a], name: "スーパー", visible: false },
        { name: "八百屋", visible: true },
        { id: ids[b], name: "ドラッグストア", visible: true },
      ],
    });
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
});
