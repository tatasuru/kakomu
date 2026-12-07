import { z } from "zod";
import type { Avatar } from "./avatars";
import type { DinnerCandidate } from "./dinner";
import { dishRequestSchema } from "./dish";

/** 一度に見せる候補の数。「家族に聞く」では、見えている候補を送る。 */
export const SHOWN_CANDIDATES = 3;

/** POST /api/g/:groupId/dinner/ask の body。 */
export const askDinnerSchema = z
  .object({ dishes: z.array(dishRequestSchema).min(1).max(SHOWN_CANDIDATES) })
  .strict();

/** POST /api/g/:groupId/dinner/vote の body。 */
export const voteDinnerSchema = z.object({ dishKey: z.string().min(1).max(1000) }).strict();

const askedDishesSchema = z.array(
  z.object({ dishName: z.string(), dishKey: z.string(), servings: z.number() }),
);
export type AskedDish = z.infer<typeof askedDishesSchema>[number];

/** dinner_ask.dishes の JSON を読む。 */
export const parseAskedDishes = (json: string) => askedDishesSchema.parse(JSON.parse(json));

/** 今日の「家族に聞く」。 */
export type DinnerAsk = {
  /** 聞いた人の表示名。 */
  by: string;
  mine: boolean;
  dishes: Array<AskedDish>;
  votes: Array<{ name: string; avatar: Avatar; dishKey: string; mine: boolean }>;
};

/** 聞いた料理を先頭に、残りの候補をその後に並べる。候補に無くなった料理も、聞いたので出す。 */
export function askedFirst(
  candidates: ReadonlyArray<DinnerCandidate>,
  dishes: ReadonlyArray<AskedDish>,
): Array<DinnerCandidate> {
  const asked = dishes.map(
    (dish) =>
      candidates.find((candidate) => candidate.dishKey === dish.dishKey) ?? {
        ...dish,
        dishLogId: null,
        caption: null,
      },
  );
  const keys = new Set(dishes.map((dish) => dish.dishKey));
  return [...asked, ...candidates.filter((candidate) => !keys.has(candidate.dishKey))];
}

/** 候補の上に出す文。聞いた人・これから答える人・答えた人で変わる。 */
export function askHeading(ask: DinnerAsk | null): string {
  if (!ask) {
    return "今日の夕飯、どれにする？";
  }
  const dishOf = (dishKey: string) =>
    ask.dishes.find((dish) => dish.dishKey === dishKey)?.dishName ?? "";
  const myVote = ask.votes.find((vote) => vote.mine);
  if (myVote) {
    return `「${dishOf(myVote.dishKey)}が食べたい」と伝えました`;
  }
  if (!ask.mine) {
    return `${ask.by}さんが聞いています。どれがいい？`;
  }
  const [first, ...rest] = ask.votes;
  if (!first) {
    return "家族に聞いています";
  }
  return rest.length > 0
    ? `${ask.votes.length}人が答えました`
    : `${first.name}さんは${dishOf(first.dishKey)}が食べたい`;
}
