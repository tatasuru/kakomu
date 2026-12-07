import { DISH_GROUP_MONTHLY_LIMIT, dishRemaining } from "./ai/usage";
import { tonight } from "./dinner";
import { recentDishes, recentPurchases } from "./dish";
import { listStores } from "./stores";

/** 料理・食材の画面(dishPageLoader)に出すデータ。売り場は AI に渡すので、表示中のものを並べる順に返す。 */
export async function dishPageData(groupId: string, userId: string) {
  const now = Date.now();
  const [stores, dishes, purchases, remaining, dinner] = await Promise.all([
    listStores(groupId),
    recentDishes(groupId),
    recentPurchases(groupId, now),
    dishRemaining(groupId, userId, now),
    tonight(groupId, now),
  ]);
  return {
    stores: stores.filter((store) => store.visible).map(({ id, name }) => ({ id, name })),
    tonight: dinner,
    recentDishes: dishes,
    recentPurchases: purchases,
    quota: { remaining, limit: DISH_GROUP_MONTHLY_LIMIT },
  };
}
