import { dishLogTable, itemMemoryTable } from "@schema";
import { db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { BulkAddRequest } from "../shared/dish";
import { nameKey } from "../shared/normalize";
import { addDishItems, recentDishes, recentPurchases } from "./dish";
import { deleteGroup } from "./groups";
import { cookedDishes } from "./log";
import {
  HOUR,
  NOW,
  add,
  itemOf,
  memoryOf,
  resetItemRows,
  rowsOf,
  update,
} from "./testing/itemRows";

/** テストごとに作り直す、グループの売り場の id。 */
let stores: Awaited<ReturnType<typeof resetItemRows>>;

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

beforeEach(async () => {
  stores = await resetItemRows();
});

type Row = BulkAddRequest["items"][number];

function row(name: string, extra: Partial<Row> = {}): Row {
  return {
    id: crypto.randomUUID(),
    name,
    quantity: 1,
    unit: "",
    storeId: stores.supermarket,
    ...extra,
  };
}

function request(items: Array<Row>, extra: Partial<BulkAddRequest> = {}): BulkAddRequest {
  return { id: crypto.randomUUID(), dishName: "肉じゃが", servings: 2, items, ...extra };
}

function bulk(body: BulkAddRequest, groupId = "home", now = NOW) {
  return addDishItems({
    groupId,
    userId: groupId === "home" ? "tatsu" : "other",
    request: body,
    now,
  });
}

describe("addDishItems", () => {
  it("料理名を付けて入れ、つくった料理を1行残す", async () => {
    const result = await bulk(
      request([row("じゃがいも", { quantity: 3, unit: "個" }), row("しょうゆ", { unit: "本" })]),
    );

    expect(result.ok && result.items).toHaveLength(2);
    expect(await rowsOf("home")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "じゃがいも",
          quantity: 3,
          unit: "個",
          storeId: stores.supermarket,
          dishName: "肉じゃが",
          assignedBy: "ai",
          addedBy: "tatsu",
          status: "to_buy",
        }),
        expect.objectContaining({ name: "しょうゆ", dishName: "肉じゃが" }),
      ]),
    );
    expect(await db.select().from(dishLogTable)).toMatchObject([
      { groupId: "home", dishName: "肉じゃが", servings: 2, itemCount: 2, createdBy: "tatsu" },
    ]);
  });

  it("買うものに同じ品目があれば数を足す(F-4.4)。料理名の無い行には料理名を付ける", async () => {
    const onion = itemOf(await add("玉ねぎ", { quantity: 1, unit: "個" }));

    await bulk(request([row("たまねぎ", { quantity: 2, unit: "個" })]));

    const rows = await rowsOf("home");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: onion.id, quantity: 3, dishName: "肉じゃが" });
  });

  it("同じ品目が2回あれば1行にまとめる", async () => {
    await bulk(request([row("砂糖", { unit: "袋" }), row("さとう", { unit: "袋" })]));

    expect(await rowsOf("home")).toMatchObject([{ quantity: 2 }]);
  });

  it("覚えていない品目は AI の売り場で覚える。人が直した売り場があれば、そちらに入れて上書きしない", async () => {
    const moved = itemOf(await add("しらたき"));
    await update(moved.id, { storeId: stores.drugstore });
    await update(moved.id, { status: "purchased" });

    await bulk(request([row("しらたき"), row("牛こま肉", { unit: "g", quantity: 200 })]));

    const shirataki = (await rowsOf("home")).find(
      (item) => item.name === "しらたき" && item.status === "to_buy",
    );
    expect(shirataki).toMatchObject({ storeId: stores.drugstore, assignedBy: "memory" });
    const memory = await memoryOf("home");
    expect(memory.find((m) => m.nameKey === nameKey("しらたき"))).toMatchObject({
      storeId: stores.drugstore,
      source: "user",
    });
    expect(memory.find((m) => m.nameKey === nameKey("牛こま肉"))).toMatchObject({
      storeId: stores.supermarket,
      source: "ai",
      quantity: 200,
      unit: "g",
    });
  });

  it("ほかのグループの売り場は断り、何も入れない", async () => {
    const result = await bulk(
      request([row("じゃがいも"), row("にんじん", { storeId: stores.othersStore })]),
    );

    expect(result).toEqual({ ok: false, reason: "unknown_store" });
    expect(await rowsOf("home")).toEqual([]);
    expect(await db.select().from(dishLogTable)).toEqual([]);
  });

  it("同じ id の送り直しは、二重に入れずに同じ品目を返す", async () => {
    const body = request([row("じゃがいも", { quantity: 3, unit: "個" })]);
    const first = await bulk(body);
    const again = await bulk(body);

    expect(again).toEqual(first);
    expect(await rowsOf("home")).toMatchObject([{ quantity: 3 }]);
    expect(await db.select().from(dishLogTable)).toHaveLength(1);
  });

  it("同じ id を同時に送っても1回だけ入れる", async () => {
    const body = request([row("じゃがいも", { quantity: 3, unit: "個" })]);
    const [a, b] = await Promise.all([bulk(body), bulk(body)]);

    expect(a.ok && b.ok).toBe(true);
    expect(await rowsOf("home")).toMatchObject([{ quantity: 3 }]);
  });

  it("ほかのグループが使った id では入れない", async () => {
    const body = request([row("じゃがいも", { storeId: stores.othersStore })]);
    await bulk(body, "others");

    expect(await bulk({ ...body, items: [{ ...body.items[0], storeId: null }] })).toEqual({
      ok: false,
      reason: "id_conflict",
    });
    expect(await rowsOf("home")).toEqual([]);
  });

  it("25品を入れられる", async () => {
    const items = Array.from({ length: 25 }, (_, i) => row(`材料${i}`));
    const result = await bulk(request(items));

    expect(result.ok && result.items).toHaveLength(25);
    expect(await memoryOf("home")).toHaveLength(25);
  });

  it("グループを消すと、つくった料理の行も消える", async () => {
    await bulk(request([row("じゃがいも")]));
    await deleteGroup("home");

    expect(await db.select().from(dishLogTable)).toEqual([]);
    expect(
      await db.select().from(itemMemoryTable).where(eq(itemMemoryTable.groupId, "home")),
    ).toEqual([]);
  });
});

describe("recentDishes", () => {
  it("同じ料理名は新しい1つにまとめ、新しい順に10件まで", async () => {
    for (const [i, name] of [
      "カレー",
      "肉じゃが",
      "カレー",
      ...Array.from({ length: 10 }, (_, n) => `料理${n}`),
    ].entries()) {
      await bulk(
        request([row(`材料${i}`)], { dishName: name, servings: i + 1 > 8 ? 8 : i + 1 }),
        "home",
        NOW + i * HOUR,
      );
    }

    const dishes = await recentDishes("home");
    expect(dishes).toHaveLength(10);
    expect(dishes[0]).toMatchObject({ dishName: "料理9", createdAt: NOW + 12 * HOUR });
    expect(dishes.map((d) => d.dishName)).not.toContain("肉じゃが");
  });

  it("同じ料理は、最後につくったときの id と人数を返す", async () => {
    await bulk(request([row("a")], { dishName: "カレー", servings: 2 }), "home", NOW);
    const latest = request([row("b")], { dishName: "カレー", servings: 4 });
    await bulk(latest, "home", NOW + HOUR);

    expect(await recentDishes("home")).toEqual([
      { id: latest.id, dishName: "カレー", servings: 4, createdAt: NOW + HOUR },
    ]);
  });
});

describe("cookedDishes", () => {
  it("同じ料理名もまとめず、新しい順に20件ずつ返す。入れた品目の数を返す", async () => {
    for (let i = 0; i < 22; i += 1) {
      const items = i === 21 ? [row("a"), row("b"), row("c")] : [row(`材料${i}`)];
      await bulk(
        request(items, { dishName: i % 2 ? "カレー" : "肉じゃが" }),
        "home",
        NOW + i * HOUR,
      );
    }

    const { dishes, nextDish } = await cookedDishes("home", null);
    expect(dishes.map((d) => d.createdAt)).toEqual(
      Array.from({ length: 20 }, (_, n) => NOW + (21 - n) * HOUR),
    );
    expect(nextDish).toBe(dishes[19]?.id);
    const rest = await cookedDishes("home", nextDish);
    expect(rest.dishes.map((d) => d.createdAt)).toEqual([NOW + HOUR, NOW]);
    expect(rest.nextDish).toBeNull();
    expect(dishes.slice(0, 2)).toMatchObject([
      { dishName: "カレー", servings: 2, itemCount: 3 },
      { dishName: "肉じゃが", servings: 2, itemCount: 1 },
    ]);
  });

  it("同じ時刻の料理が続く所で区切っても、抜けも重なりも無い", async () => {
    for (let i = 0; i < 25; i += 1) {
      await bulk(request([row(`材料${i}`)]));
    }
    const first = await cookedDishes("home", null);
    const rest = await cookedDishes("home", first.nextDish);

    expect(new Set([...first.dishes, ...rest.dishes].map((d) => d.id)).size).toBe(25);
  });

  it("ほかのグループの料理は出ない。続きの目印に渡しても使わない", async () => {
    await bulk(request([row("a")], { dishName: "カレー" }), "home");
    const others = request([row("b", { storeId: null })], { dishName: "親子丼" });
    await bulk(others, "others", NOW + HOUR);

    expect((await cookedDishes("home", null)).dishes.map((d) => d.dishName)).toEqual(["カレー"]);
    expect((await cookedDishes("home", others.id)).dishes).toEqual([]);
  });
});

describe("recentPurchases", () => {
  it("14日以内に買った品目を、いちばん新しい購入の時刻で返す", async () => {
    const old = itemOf(await add("しょうゆ"));
    await update(old.id, { status: "purchased" }, NOW - 15 * 24 * HOUR);
    const onion = itemOf(await add("玉ねぎ"));
    await update(onion.id, { status: "purchased" }, NOW - 2 * 24 * HOUR);
    const toBuy = itemOf(await add("にんじん"));

    expect(await recentPurchases("home", NOW)).toEqual([
      { nameKey: nameKey("玉ねぎ"), purchasedAt: NOW - 2 * 24 * HOUR },
    ]);
    expect(toBuy.status).toBe("to_buy");
  });
});
