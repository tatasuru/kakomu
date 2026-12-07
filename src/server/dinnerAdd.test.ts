import { dinnerTable } from "@schema";
import { db } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { tonight } from "./dinner";
import { deleteGroup } from "./groups";
import { TOMORROW, addDish, decide, dinnersOf, drop, requestOf } from "./testing/dinnerRows";
import { HOUR, NOW, resetItemRows, update } from "./testing/itemRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

beforeEach(async () => {
  await resetItemRows();
});

describe("料理からの追加と今日の夕飯", () => {
  it("決まっていなければ、その料理に決める。別の料理に決まっていれば変えない", async () => {
    const curry = await addDish(requestOf("カレー", ["じゃがいも"]));
    const gyoza = await addDish(requestOf("餃子", ["ひき肉"]), NOW + HOUR);

    expect([curry.tonight, gyoza.tonight]).toEqual([true, false]);
    expect(await dinnersOf("home")).toMatchObject([
      { dishName: "カレー", servings: 4, dishLogId: curry.id },
    ]);
  });

  it("同じ料理に決まっていれば、新しい追加と人数に替える。新しく決まったとは返さない", async () => {
    await decide("カレー");
    const curry = await addDish(requestOf("かれー", ["じゃがいも"], 5), NOW + HOUR);

    expect(curry.tonight).toBe(false);
    expect(await dinnersOf("home")).toMatchObject([
      { dishName: "カレー", servings: 5, dishLogId: curry.id, decidedAt: NOW },
    ]);
  });

  it("送り直しには同じ答えを返す。その間にやめた夕飯は、決め直さない", async () => {
    const request = requestOf("カレー", ["じゃがいも"]);
    await addDish(request);
    expect(await addDish(request, NOW + 1)).toMatchObject({ tonight: true });

    await drop("カレー", "keep");
    expect(await addDish(request, NOW + 2)).toMatchObject({ tonight: false });
    expect(await dinnersOf("home")).toEqual([]);
  });

  it("同じ要求が同時に届いても、決めるのは1回", async () => {
    const request = requestOf("カレー", ["じゃがいも"]);
    const results = await Promise.all([addDish(request), addDish(request)]);

    expect(results.map((result) => result.tonight)).toEqual([true, true]);
    expect(await dinnersOf("home")).toHaveLength(1);
  });

  it("夕飯にしなかった料理を次の日に決めると、追加してある材料につなぐ", async () => {
    await decide("カレー");
    const salad = await addDish(requestOf("サラダ", ["レタス", "トマト"]));
    await update(salad.items[0].id, { status: "purchased" });

    await decide("サラダ", TOMORROW);

    expect(await tonight("home", TOMORROW)).toMatchObject({
      state: "shopping",
      dishLogId: salad.id,
      remaining: 1,
      others: [],
    });
  });

  it("前の日の夕飯にした料理の材料には、つながない", async () => {
    await addDish(requestOf("カレー", ["じゃがいも"]));
    await decide("カレー", TOMORROW);

    expect(await tonight("home", TOMORROW)).toMatchObject({ state: "decided" });
  });

  it("グループを消すと、夕飯の行も消える", async () => {
    await decide("カレー");
    await decide("餃子", NOW, "others");
    await deleteGroup("home");

    expect(await db.select().from(dinnerTable)).toMatchObject([{ groupId: "others" }]);
  });
});
