import { groupLiveEpoch } from "./live";
import { newsRequests } from "./news";
import { newsDinners } from "./newsDinners";

/** おしらせ(newsPageLoader)に出すデータ。依頼1件の画面では、その依頼だけを読む。 */
export async function newsPageData(groupId: string, userId: string, requestId?: string) {
  const now = Date.now();
  const [requests, dinners, liveEpoch] = await Promise.all([
    newsRequests(groupId, userId, now, requestId),
    requestId ? [] : newsDinners(groupId, userId, now),
    groupLiveEpoch(groupId),
  ]);
  return { requests, dinners, liveEpoch: liveEpoch ?? 0, loadedAt: now };
}
