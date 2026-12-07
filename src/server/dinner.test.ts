import { itemRequestTable } from "@schema";
import { db } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { nameKey } from "../shared/normalize";
import { tonight } from "./dinner";
import { deleteItem } from "./items";
import { purgeOld } from "./purge";
import {
  TOMORROW,
  addDish,
  canceledAt,
  decide,
  dinnersOf,
  drop,
  liveNames,
  requestOf,
} from "./testing/dinnerRows";
import { insertMember, insertUser } from "./testing/groupRows";
import { HOUR, NOW, add, resetItemRows, rowsOf, update } from "./testing/itemRows";
import { published } from "./testing/live";
import { send } from "./testing/requestRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);
vi.mock("./push", () => ({ sendToUser: vi.fn() }));

beforeEach(async () => {
  await resetItemRows();
});

describe("decideDinner", () => {
  it("今日の夕飯を決める。もう決まっていれば書かずに、決まっている料理を返す", async () => {
    expect(await decide("カレー")).toEqual({ dishName: "カレー", dishKey: nameKey("カレー") });
    expect(await decide("餃子")).toEqual({ dishName: "カレー", dishKey: nameKey("カレー") });

    expect(await dinnersOf("home")).toMatchObject([
      { day: "2026-12-03", dishName: "カレー", servings: 3, dishLogId: null, decidedBy: "tatsu" },
    ]);
  });

  it("2人が同時に別の料理を決めても、1つに決まり、2人に同じ料理を返す", async () => {
    const [a, b] = await Promise.all([decide("カレー"), decide("餃子")]);

    expect(a).toEqual(b);
    expect(await dinnersOf("home")).toMatchObject([a]);
  });

  it("グループごとに決める", async () => {
    await decide("カレー");
    await decide("餃子", NOW, "others");

    expect(await dinnersOf("home")).toMatchObject([{ dishName: "カレー" }]);
    expect(await dinnersOf("others")).toMatchObject([{ dishName: "餃子" }]);
  });

  it("JST の0時で次の日になり、また決められる", async () => {
    const midnight = Date.parse("2026-12-03T15:00:00Z");
    await decide("カレー", midnight - 1);
    expect(await tonight("home", midnight - 1)).toMatchObject({ state: "decided" });
    expect(await tonight("home", midnight)).toMatchObject({ state: "undecided" });

    expect(await decide("餃子", midnight)).toMatchObject({ dishName: "餃子" });
    expect((await dinnersOf("home")).map((dinner) => dinner.day)).toEqual([
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("材料を残してやめた料理を次の日に決めると、その材料につなぎ直す", async () => {
    const curry = await addDish(requestOf("カレー", ["じゃがいも", "にんじん"]));
    await drop("カレー", "keep");
    expect(await canceledAt(curry.id)).toBe(NOW);

    await decide("カレー", TOMORROW);

    expect(await tonight("home", TOMORROW)).toMatchObject({
      state: "shopping",
      dishLogId: curry.id,
      remaining: 2,
      removable: 2,
    });
    expect(await canceledAt(curry.id)).toBeNull();
  });

  it("材料を消してやめた料理は、前からあった品目が残っていても、つなぎ直さない", async () => {
    await add("牛乳", { quantity: 1, unit: "個" });
    await addDish(requestOf("カレー", ["牛乳", "じゃがいも"]));
    expect(await drop("カレー", "remove")).toEqual({ dropped: true, removed: 1 });

    await decide("カレー");

    expect(await liveNames()).toEqual(["牛乳"]);
    expect(await tonight("home", NOW)).toMatchObject({ state: "decided" });
  });

  it("材料を消してやめた料理は、買った材料が残っていても、つなぎ直さない", async () => {
    const { items } = await addDish(requestOf("カレー", ["豚肉", "じゃがいも"]));
    await update(items[0].id, { status: "purchased" });
    expect(await drop("カレー", "remove")).toEqual({ dropped: true, removed: 1 });

    await decide("カレー");

    expect(await liveNames()).toHaveLength(1);
    expect(await tonight("home", NOW)).toMatchObject({ state: "decided" });
  });

  it("材料が残っていない・別の料理・7日より前・ほかのグループの追加には、つなぎ直さない", async () => {
    await addDish(requestOf("カレー", ["じゃがいも"]));
    await drop("カレー", "remove");
    await addDish(requestOf("餃子", ["ひき肉"]));
    await drop("餃子", "keep");
    await addDish(requestOf("鍋", ["白菜"]), NOW, "others");
    await drop("鍋", "keep", NOW, "others");

    for (const [dishName, now] of [
      ["カレー", NOW + HOUR],
      ["鍋", NOW + 2 * 24 * HOUR],
      ["餃子", NOW + 8 * 24 * HOUR],
    ] as const) {
      await decide(dishName, now);
      expect(await tonight("home", now)).toMatchObject({ state: "decided", dishName });
    }
    expect((await dinnersOf("home")).map((dinner) => dinner.dishLogId)).toEqual([null, null, null]);
  });
});

describe("tonight", () => {
  it("決める → 材料を入れる → 買う、で状態が進む", async () => {
    expect(await tonight("home", NOW)).toMatchObject({ state: "undecided" });

    await decide("カレー");
    const dinner = { others: [], dishName: "カレー", dishKey: nameKey("カレー") };
    expect(await tonight("home", NOW)).toEqual({
      ...dinner,
      state: "decided",
      servings: 3,
      dishLogId: null,
    });

    const { id, items } = await addDish(requestOf("カレー", ["じゃがいも", "にんじん"]));
    const shopping = { ...dinner, servings: 4, dishLogId: id };
    expect(await tonight("home", NOW)).toEqual({
      ...shopping,
      state: "shopping",
      remaining: 2,
      removable: 2,
    });

    await update(items[0].id, { status: "purchased" });
    expect(await tonight("home", NOW)).toMatchObject({ state: "shopping", remaining: 1 });
    await update(items[1].id, { status: "purchased" });
    expect(await tonight("home", NOW)).toEqual({ ...shopping, state: "ready" });
  });

  it("材料を全部消したら、決めただけの状態に戻る", async () => {
    const { id, items } = await addDish(requestOf("カレー", ["じゃがいも"]));
    await deleteItem("home", items[0].id, NOW);

    expect(await tonight("home", NOW)).toMatchObject({ state: "decided", dishLogId: id });
  });

  it("前からあった品目も材料に数えるが、消せる品目には数えない。関係の無い品目は数えない", async () => {
    await add("じゃがいも", { quantity: 1, unit: "個" });
    await add("牛乳");
    await addDish(requestOf("カレー", ["じゃがいも", "にんじん", "玉ねぎ"]));
    // 追加した後に、ほかの人が同じ品目を足した。
    await add("玉ねぎ", { quantity: 2, unit: "個" });

    expect(await tonight("home", NOW)).toMatchObject({ remaining: 3, removable: 1 });
  });

  it("追加の記録が30日で消えた古い品目も、前からあった品目として残す", async () => {
    await add("じゃがいも", { quantity: 1, unit: "個" }, "home", NOW - 31 * 24 * HOUR);
    await purgeOld(NOW);
    await addDish(requestOf("カレー", ["じゃがいも"]));

    expect(await tonight("home", NOW)).toMatchObject({ remaining: 1, removable: 0 });
  });

  it("決めただけのときは、前に作ったときのレシピを指す", async () => {
    const before = await addDish(requestOf("カレー", ["じゃがいも"]));
    await decide("カレー", TOMORROW);

    expect(await tonight("home", TOMORROW)).toMatchObject({
      state: "decided",
      dishLogId: before.id,
    });
  });

  it("決まっていなければ、このグループの記録から候補を出す", async () => {
    await addDish(requestOf("グラタン", ["マカロニ"]));
    await addDish(requestOf("シチュー", ["鶏肉"]), NOW, "others");
    const later = NOW + 21 * 24 * HOUR;

    const result = await tonight("home", later);
    const candidates = result.state === "undecided" ? result.candidates : [];
    expect(candidates[0]).toMatchObject({
      dishName: "グラタン",
      servings: 4,
      caption: "3週間ぶり",
    });
    expect(candidates.map(({ dishName }) => dishName)).not.toContain("シチュー");
  });
});

describe("dropDinner", () => {
  it("keep は夕飯だけをやめ、材料を残す。作った料理には数えない", async () => {
    const { id } = await addDish(requestOf("カレー", ["じゃがいも"]));

    expect(await drop("カレー", "keep")).toEqual({ dropped: true, removed: 0 });
    expect(await dinnersOf("home")).toEqual([]);
    expect(await canceledAt(id)).toBe(NOW);
    expect(await liveNames()).toEqual(["じゃがいも"]);
  });

  it("remove は、この夕飯のために足して、まだ買っていない品目だけを消す", async () => {
    await add("じゃがいも", { quantity: 1, unit: "個" });
    const { items } = await addDish(
      requestOf("カレー", ["じゃがいも", "にんじん", "玉ねぎ", "豚肉"]),
    );
    await add("玉ねぎ", { quantity: 2, unit: "個" });
    const pork = items.find((item) => item.name === "豚肉");
    await update(pork?.id ?? "", { status: "purchased" });
    await addDish(requestOf("餃子", ["ひき肉"]));
    await addDish(requestOf("カレー", ["にんじん"]), NOW, "others");

    expect(await drop("カレー", "remove")).toEqual({ dropped: true, removed: 1 });
    expect((await liveNames()).sort()).toEqual(["じゃがいも", "ひき肉", "玉ねぎ", "豚肉"].sort());
    expect(await liveNames("others")).toEqual(["にんじん"]);
    expect(await dinnersOf("others")).toHaveLength(1);
  });

  it("2回送っても結果は同じ", async () => {
    const { id, items } = await addDish(requestOf("カレー", ["じゃがいも"]));
    await drop("カレー", "remove");
    expect(await drop("カレー", "remove", NOW + HOUR)).toEqual({ dropped: false, removed: 0 });

    expect(await canceledAt(id)).toBeUndefined();
    expect((await rowsOf("home")).find((item) => item.id === items[0].id)?.deletedAt).toBe(NOW);
  });

  it("remove は、やめた追加の記録だけを消し、前に作ったときのレシピは開ける", async () => {
    const before = await addDish(requestOf("カレー", ["じゃがいも"]), NOW - 240 * HOUR);
    const today = await addDish(requestOf("カレー", ["にんじん"]));
    const theirs = await addDish(requestOf("カレー", ["にんじん"]), NOW, "others");

    await drop("カレー", "remove");

    expect(await canceledAt(today.id)).toBeUndefined();
    expect(await canceledAt(before.id)).toBeNull();
    expect(await canceledAt(theirs.id)).toBeNull();
    await decide("カレー");
    expect(await tonight("home", NOW)).toMatchObject({ dishLogId: before.id });
  });

  it("もう別の料理に変わっていれば、何もしない", async () => {
    await addDish(requestOf("餃子", ["ひき肉"]));

    expect(await drop("カレー", "remove")).toEqual({ dropped: false, removed: 0 });
    expect(await dinnersOf("home")).toMatchObject([{ dishName: "餃子" }]);
    expect(await liveNames()).toEqual(["ひき肉"]);
  });

  it("消した品目をほかの画面に流し、頼んでいた依頼を終わりにする", async () => {
    await insertUser("yu");
    await insertMember("home", "yu", "member");
    const { items } = await addDish(requestOf("カレー", ["じゃがいも", "にんじん"]));
    await send(items.map((item) => item.id));
    published.length = 0;

    await drop("カレー", "remove");

    expect(published.map(({ data }) => data)).toMatchObject([
      { type: "items", items: items.map(() => ({ deletedAt: NOW })), clientId: null },
      { type: "requests" },
    ]);
    expect(await db.select().from(itemRequestTable)).toMatchObject([{ doneAt: NOW }]);
  });
});
