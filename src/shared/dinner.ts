import { z } from "zod";
import { DEFAULT_SERVINGS, dishRequestSchema } from "./dish";
import { nameKey } from "./normalize";
import { DAY_MS, jstDay } from "./time";

/** 作ってからこの日数がたつまでは、候補に出さない(docs/specs/dinner.md)。 */
export const COOKED_RECENTLY_DAYS = 7;

/** loader が返す候補の数。画面は3つずつ出す。 */
export const CANDIDATES_MAX = 30;

/** 記録の少ないグループでも選べるように足す、ふつうの家の夕飯。 */
export const STANDARD_DINNERS: ReadonlyArray<string> = [
  "カレー",
  "肉じゃが",
  "生姜焼き",
  "唐揚げ",
  "ハンバーグ",
  "焼き魚",
  "麻婆豆腐",
  "親子丼",
  "オムライス",
  "焼きそば",
  "豚汁",
  "寄せ鍋",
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
  const standards = STANDARD_DINNERS.filter((dishName) => !dishes.has(nameKey(dishName)));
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
