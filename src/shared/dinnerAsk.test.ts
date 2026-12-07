import { describe, expect, it } from "vite-plus/test";
import { askHeading, askedFirst } from "./dinnerAsk";
import type { DinnerAsk } from "./dinnerAsk";

const dish = (dishName: string) => ({ dishName, dishKey: dishName, servings: 3 });
const candidate = (dishName: string) => ({ ...dish(dishName), dishLogId: "log", caption: "定番" });
const vote = (name: string, dishKey: string, mine = false) => ({
  name,
  avatar: "sky" as const,
  dishKey,
  mine,
});
const ask = (over: Partial<DinnerAsk>): DinnerAsk => ({
  by: "たつ",
  mine: true,
  dishes: [dish("餃子"), dish("鍋")],
  votes: [],
  ...over,
});

describe("askedFirst", () => {
  it("聞いた料理を先頭に並べ、候補に無い料理も出す", () => {
    const candidates = [candidate("焼き魚"), candidate("餃子")];

    expect(askedFirst(candidates, ask({}).dishes)).toEqual([
      candidate("餃子"),
      { ...dish("鍋"), dishLogId: null, caption: null },
      candidate("焼き魚"),
    ]);
  });
});

describe("askHeading", () => {
  it.each([
    [null, "今日の夕飯、どれにする？"],
    [ask({}), "家族に聞いています"],
    [ask({ votes: [vote("ゆう", "餃子")] }), "ゆうさんは餃子が食べたい"],
    [ask({ votes: [vote("ゆう", "餃子"), vote("はな", "鍋")] }), "2人が答えました"],
    [ask({ mine: false }), "たつさんが聞いています。どれがいい？"],
    [ask({ mine: false, votes: [vote("ゆう", "鍋", true)] }), "「鍋が食べたい」と伝えました"],
  ])("聞いた人・答える人・答えた人で文が変わる(%#)", (given, expected) => {
    expect(askHeading(given)).toBe(expected);
  });
});
