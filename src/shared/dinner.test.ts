import { describe, expect, it } from "vite-plus/test";
import {
  CANDIDATES_MAX,
  STANDARD_DINNERS,
  dinnerCandidates,
  otherDishes,
  sinceCaption,
} from "./dinner";
import type { CookedHistory } from "./dinner";
import { nameKey } from "./normalize";
import { DAY_MS, jstDay } from "./time";

// JST の 2026-12-07 18:00。
const NOW = Date.parse("2026-12-07T09:00:00Z");
const ago = (days: number) => NOW - days * DAY_MS;

type Log = CookedHistory["logs"][number];
type Dinner = CookedHistory["dinners"][number];

const log = (dishName: string, days: number, extra: Partial<Log> = {}): Log => ({
  id: `${dishName}-${days}`,
  dishName,
  dishKey: nameKey(dishName),
  servings: 3,
  createdAt: ago(days),
  canceledAt: null,
  ...extra,
});
const dinner = (dishName: string, days: number, extra: Partial<Dinner> = {}): Dinner => ({
  day: jstDay(ago(days)),
  dishName,
  dishKey: nameKey(dishName),
  servings: 3,
  dishLogId: null,
  ...extra,
});

/** 定番を除いた候補。loader と同じく、記録は新しい順に渡す。 */
function fromHistory(logs: Array<Log>, dinners: Array<Dinner> = []) {
  return dinnerCandidates({ logs, dinners }, NOW).filter(({ caption }) => caption !== "定番");
}
const names = (candidates: ReturnType<typeof dinnerCandidates>) =>
  candidates.map(({ dishName }) => dishName);

const standardsOn = (now: number) => names(dinnerCandidates({ logs: [], dinners: [] }, now));

describe("dinnerCandidates", () => {
  it("2回以上作った料理を先に、その中は最後に作ってから長い順に並べる", () => {
    const candidates = fromHistory([
      log("餃子", 8),
      log("グラタン", 14),
      log("カレー", 21),
      log("カレー", 40),
      log("餃子", 50),
      log("すき焼き", 90),
    ]);

    expect(candidates.map(({ dishName, caption }) => [dishName, caption])).toEqual([
      ["カレー", "3週間ぶり"],
      ["餃子", "1週間ぶり"],
      ["すき焼き", "3か月ぶり"],
      ["グラタン", "2週間ぶり"],
    ]);
  });

  it("作ってから7日たつまでは、定番としても出さない。7日目から出す", () => {
    const candidates = dinnerCandidates(
      { logs: [log("カレー", 6), log("餃子", 7)], dinners: [dinner("親子丼", 1)] },
      NOW,
    );

    expect(names(candidates)).toContain("餃子");
    expect(names(candidates)).not.toContain("カレー");
    expect(names(candidates)).not.toContain("親子丼");
  });

  it("日は JST で数える。6日と少し前でも、JST で7日前の日なら出す", () => {
    // JST の 11-30 23:30。
    const late = Date.parse("2026-11-30T14:30:00Z");
    expect(names(fromHistory([log("餃子", 0, { createdAt: late })]))).toEqual(["餃子"]);
  });

  it("夕飯が指す dish_log は、その夕飯と合わせて1回と数え、夕飯の日に作ったことにする", () => {
    const candidates = fromHistory(
      [log("グラタン", 22), log("シチュー", 30), log("シチュー", 60)],
      [dinner("グラタン", 20, { dishLogId: "グラタン-22" })],
    );

    // グラタンを2回と数えると、シチューと同じ組に入る。22日前で数えると「3週間ぶり」になる。
    expect(candidates).toMatchObject([
      { dishName: "シチュー", caption: "1か月ぶり" },
      { dishName: "グラタン", caption: "2週間ぶり", dishLogId: "グラタン-22" },
    ]);
  });

  it("やめた料理は作ったと数えない。一度も作っていなければ、説明を付けずに記録の最後に出す", () => {
    const canceled = { canceledAt: NOW };
    const candidates = fromHistory([
      log("ロールキャベツ", 1, canceled),
      log("餃子", 1, { ...canceled, id: "dropped", servings: 5 }),
      log("グラタン", 8),
      log("餃子", 30),
    ]);

    expect(candidates).toMatchObject([
      // レシピと人数は、やめた分も含めていちばん新しいもの。
      { dishName: "餃子", servings: 5, dishLogId: "dropped", caption: "1か月ぶり" },
      { dishName: "グラタン", servings: 3, dishLogId: "グラタン-8", caption: "1週間ぶり" },
      { dishName: "ロールキャベツ", servings: 3, dishLogId: "ロールキャベツ-1", caption: null },
    ]);
  });

  it("記録が無ければ定番を2人分で出す。あれば最後に使った人数にし、同じ料理は重ねない", () => {
    const first = dinnerCandidates({ logs: [], dinners: [] }, NOW);
    expect(names(first).sort()).toEqual([...STANDARD_DINNERS].sort());
    expect(first[0]).toMatchObject({
      servings: 2,
      dishLogId: null,
      caption: "定番",
    });

    const later = dinnerCandidates(
      { logs: [log("かれー", 10, { servings: 4 })], dinners: [dinner("餃子", 9, { servings: 5 })] },
      NOW,
    );
    expect(names(later).filter((name) => nameKey(name) === nameKey("カレー"))).toEqual(["かれー"]);
    expect(later.find(({ caption }) => caption === "定番")?.servings).toBe(5);
  });

  it("定番は日ごとに3つずつずらし、同じ日は同じ順で出す", () => {
    expect(standardsOn(NOW + DAY_MS).slice(0, 3)).toEqual(standardsOn(NOW).slice(3, 6));
    expect(standardsOn(NOW + 1)).toEqual(standardsOn(NOW));
  });

  it("60件までにする", () => {
    const logs = Array.from({ length: 70 }, (_, i) => log(`料理${i}`, 10 + i));
    expect(dinnerCandidates({ logs, dinners: [] }, NOW)).toHaveLength(CANDIDATES_MAX);
  });
});

const others = (logs: Array<Log>, dinners: Array<Dinner> = []) =>
  otherDishes({ logs, dinners }, NOW).map(({ id }) => id);

describe("otherDishes", () => {
  it("3日以内に材料を追加した料理を、新しい順に3つまで出し、同じ料理はまとめる", () => {
    const logs = [log("サラダ", 0), log("豚汁", 1), log("サラダ", 1), log("餃子", 2)];
    expect(others([...logs, log("カレー", 3)])).toEqual(["サラダ-0", "豚汁-1", "餃子-2"]);
    expect(others([log("春巻き", 0), ...logs])).toHaveLength(3);
  });

  it("追加した日から後に夕飯にした料理は出さない。それより前の夕飯は関係しない", () => {
    const logs = [log("サラダ", 0), log("カレー", 1), log("豚汁", 1)];
    expect(others(logs, [dinner("カレー", 0), dinner("豚汁", 1), dinner("サラダ", 2)])).toEqual([
      "サラダ-0",
    ]);
  });

  it("材料を残してやめた料理は出す", () => {
    expect(others([log("お弁当", 0, { canceledAt: NOW })])).toEqual(["お弁当-0"]);
  });
});

describe("sinceCaption", () => {
  it.each([
    [7, "1週間ぶり"],
    [13, "1週間ぶり"],
    [21, "3週間ぶり"],
    [27, "3週間ぶり"],
    [28, "1か月ぶり"],
    [59, "1か月ぶり"],
    [60, "2か月ぶり"],
    [364, "11か月ぶり"],
    [365, "1年以上ぶり"],
  ])("%i日は「%s」", (days, caption) => {
    expect(sinceCaption(days)).toBe(caption);
  });
});
