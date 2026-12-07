import { useGroupReload } from "../groupReload";
import { requestApi } from "../list/requestApi";
import { useRequestReply } from "../list/requestReply";

/** おしらせの一覧と1件の画面の動き(docs/specs/news.md)。依頼への返事と、ほかのメンバーの変更の反映。 */
export function useNews(groupId: string, source: () => { liveEpoch: number; loadedAt: number }) {
  const { router, clientId, refresh } = useGroupReload(groupId, source);
  return { clientId, ...useRequestReply(requestApi(groupId, clientId), router, refresh) };
}
