import { z } from "zod";
import { DEFAULT_SERVINGS, dishRequestSchema } from "./dish";
import { nameKey } from "./normalize";
import { DAY_MS, jstDay } from "./time";

/** 作ってからこの日数がたつまでは、候補に出さない(docs/specs/dinner.md)。 */
export const COOKED_RECENTLY_DAYS = 7;

/** 夕飯にしていない料理を、材料を追加した日からこの日数だけ出す(仮決め)。 */
const OTHER_DISH_DAYS = 3;
const OTHER_DISHES_MAX = 3;

/** loader が返す候補の数。画面は3つずつ出す。 */
export const CANDIDATES_MAX = 60;

/** 記録の少ないグループでも選べるように足す、ふつうの家の夕飯。似た料理が続かない順に並べる。 */
export const STANDARD_DINNERS: ReadonlyArray<string> = [
  "カレー",
  "生姜焼き",
  "焼き魚",
  "麻婆豆腐",
  "オムライス",
  "肉じゃが",
  "唐揚げ",
  "寄せ鍋",
  "ハンバーグ",
  "親子丼",
  "ぶりの照り焼き",
  "餃子",
  "クリームシチュー",
  "豚汁",
  "チキン南蛮",
  "焼きそば",
  "鮭のムニエル",
  "回鍋肉",
  "ロールキャベツ",
  "牛丼",
  "さばの味噌煮",
  "青椒肉絲",
  "ミートソースパスタ",
  "筑前煮",
  "とんかつ",
  "チャーハン",
  "鶏の照り焼き",
  "キムチ鍋",
  "グラタン",
  "お好み焼き",
  "アジフライ",
  "エビチリ",
  "ハヤシライス",
  "肉豆腐",
  "鶏つくね",
  "豚の角煮",
  "ナポリタン",
  "おでん",
  "野菜炒め",
  "すき焼き",
];

/** 候補の1つ。dishLogId は、その料理のいちばん新しい dish_log の id で、レシピを開くのに使う。 */
export type DinnerCandidate = {
  dishName: string;
  dishKey: string;
  servings: number;
  dishLogId: string | null;
  /** 「3週間ぶり」「定番」。やめただけで作っていない料理は null。 */
  caption: string | null;
};

type Dinner = { dishName: string; dishKey: string; servings: number; dishLogId: string | null };

/** 今日の夕飯の状態。材料は、その夕飯の追加(dish_log)で入れた品目のうち、消していないものを数える。 */
export type Tonight =
  | { state: "undecided"; candidates: Array<DinnerCandidate> }
  /** 決まっていて、リストに材料が無い。 */
  | (Dinner & { state: "decided" })
  /** 買う材料が remaining 品残っている。removable は、やめるときにリストから消せる品目の数。 */
  | (Dinner & { state: "shopping"; remaining: number; removable: number })
  /** 材料を全部買った。 */
  | (Dinner & { state: "ready" });

/** 最近材料を追加して、まだ夕飯にしていない料理。id は dish_log の id で、レシピを開くのに使う。 */
export type OtherDish = { id: string; dishName: string; servings: number };

export type DecidedTonight = Exclude<Tonight, { state: "undecided" }>;

/** POST /api/g/:groupId/dinner の body。 */
export const decideDinnerSchema = dishRequestSchema;

/** POST /api/g/:groupId/dinner/drop の body。dishKey は、やめる料理。もう別の料理に変わっていれば何もしない。 */
export const dropDinnerSchema = z
  .object({ dishKey: z.string().min(1).max(1000), items: z.enum(["remove", "keep"]) })
  .strict();

export type DropDinnerRequest = z.infer<typeof dropDinnerSchema>;

type DishRow = { dishName: string; dishKey: string; servings: number };

export type CookedHistory = {
  /** つくった料理の記録。新しい順。 */
  logs: ReadonlyArray<DishRow & { id: string; createdAt: number; canceledAt: number | null }>;
  /** これまでの夕飯。新しい順。 */
  dinners: ReadonlyArray<DishRow & { day: string; dishLogId: string | null }>;
};

/**
 * 今日の夕飯の候補。2回以上作った料理が先で、その中は最後に作ってから長い順。やめただけの料理は記録の最後、
 * そのあとに定番を足す。最近作った料理は出さない。
 * 定番は、毎日同じ料理から始まらないように、日ごとに3つずつずらす。
 * 作った回数は日で数える。夕飯が指す dish_log は、その夕飯と同じ1回なので、夕飯の日だけを数える。
 */
export function dinnerCandidates(
  { logs, dinners }: CookedHistory,
  now: number,
): Array<DinnerCandidate> {
  const servedLogs = new Set(dinners.map((dinner) => dinner.dishLogId));
  const entries = [
    ...dinners.map((dinner) => ({ ...dinner, cooked: true })),
    ...logs.map((log) => ({
      ...log,
      day: jstDay(log.createdAt),
      dishLogId: log.id,
      cooked: log.canceledAt === null && !servedLogs.has(log.id),
    })),
  ].sort((a, b) => b.day.localeCompare(a.day));

  // 新しい順に見るので、名前・人数・レシピは最初に見つけたものになる。
  const dishes = new Map<string, DishRow & { dishLogId: string | null; days: Set<string> }>();
  for (const { dishName, dishKey, servings, dishLogId, day, cooked } of entries) {
    const dish = dishes.get(dishKey) ?? {
      dishName,
      dishKey,
      servings,
      dishLogId,
      days: new Set<string>(),
    };
    dish.dishLogId ??= dishLogId;
    if (cooked) {
      dish.days.add(day);
    }
    dishes.set(dishKey, dish);
  }

  const today = jstDay(now);
  const history = [...dishes.values()]
    .flatMap(({ days, ...dish }) => {
      const [last] = days;
      const since = last ? daysBetween(last, today) : null;
      const recent = since !== null && since < COOKED_RECENTLY_DAYS;
      return recent ? [] : [{ ...dish, times: days.size, since }];
    })
    .sort(
      (a, b) => Number(b.times >= 2) - Number(a.times >= 2) || (b.since ?? -1) - (a.since ?? -1),
    );
  const first = (daysBetween("1970-01-01", today) * 3) % STANDARD_DINNERS.length;
  const standards = [...STANDARD_DINNERS.slice(first), ...STANDARD_DINNERS.slice(0, first)].filter(
    (dishName) => !dishes.has(nameKey(dishName)),
  );
  return [
    ...history.map(({ dishName, dishKey, servings, dishLogId, since }) => ({
      dishName,
      dishKey,
      servings,
      dishLogId,
      caption: since === null ? null : sinceCaption(since),
    })),
    ...standards.map((dishName) => ({
      dishName,
      dishKey: nameKey(dishName),
      servings: entries[0]?.servings ?? DEFAULT_SERVINGS,
      dishLogId: null,
      caption: "定番",
    })),
  ].slice(0, CANDIDATES_MAX);
}

/** 最近材料を追加した料理のうち、追加した日から後の夕飯になっていないもの。新しい順で、同じ料理は1つにまとめる。 */
export function otherDishes({ logs, dinners }: CookedHistory, now: number): Array<OtherDish> {
  const today = jstDay(now);
  const dishes = new Map<string, OtherDish>();
  for (const { id, dishName, dishKey, servings, createdAt } of logs) {
    const day = jstDay(createdAt);
    const served = dinners.some((dinner) => dinner.dishKey === dishKey && dinner.day >= day);
    if (daysBetween(day, today) < OTHER_DISH_DAYS && !served && !dishes.has(dishKey)) {
      dishes.set(dishKey, { id, dishName, servings });
    }
  }
  return [...dishes.values()].slice(0, OTHER_DISHES_MAX);
}

/** `YYYY-MM-DD` の2つの日の差。 */
function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

/** 最後に作ってからの日数(7日以上)を「3週間ぶり」の形にする。4週間からは、30日を1か月と数える。 */
export function sinceCaption(days: number): string {
  if (days >= 365) {
    return "1年以上ぶり";
  }
  if (days < 28) {
    return `${Math.floor(days / 7)}週間ぶり`;
  }
  return `${Math.min(Math.max(Math.floor(days / 30), 1), 11)}か月ぶり`;
}
