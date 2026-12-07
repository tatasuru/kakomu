import { askedFirst } from "../shared/dinnerAsk";
import { DISH_GROUP_MONTHLY_LIMIT, dishRemaining } from "./ai/usage";
import { tonight } from "./dinner";
import { dinnerAsk } from "./dinnerAsk";
import { recentDishes, recentPurchases } from "./dish";
import { groupLiveEpoch } from "./live";
import { listStores } from "./stores";

/** 料理・食材の画面(dishPageLoader)に出すデータ。売り場は AI に渡すので、表示中のものを並べる順に返す。 */
export async function dishPageData(groupId: string, userId: string) {
  const now = Date.now();
  const [stores, dishes, purchases, remaining, dinner, ask, liveEpoch] = await Promise.all([
    listStores(groupId),
    recentDishes(groupId),
    recentPurchases(groupId, now),
    dishRemaining(groupId, userId, now),
    tonight(groupId, now),
    dinnerAsk(groupId, userId, now),
    groupLiveEpoch(groupId),
  ]);
  return {
    stores: stores.filter((store) => store.visible).map(({ id, name }) => ({ id, name })),
    tonight:
      dinner.state === "undecided" && ask
        ? { ...dinner, candidates: askedFirst(dinner.candidates, ask.dishes) }
        : dinner,
    ask,
    liveEpoch: liveEpoch ?? 0,
    loadedAt: now,
    recentDishes: dishes,
    recentPurchases: purchases,
    quota: { remaining, limit: DISH_GROUP_MONTHLY_LIMIT },
  };
}
