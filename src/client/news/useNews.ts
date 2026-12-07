import { useRouter } from "@void/vue";
import { onBeforeUnmount, onMounted, watch } from "vue";
import { startGroupLive } from "../list/live";
import { requestApi } from "../list/requestApi";
import { useRequestReply } from "../list/requestReply";
import { forgetPages } from "../navCache";

/** これより前に読んだデータ(先読み)で出した画面は、購読した後に読み直す(リストの画面と同じ)。 */
const STALE_AFTER_MS = 2000;
const isStale = (loadedAt: number) => Date.now() - loadedAt > STALE_AFTER_MS;

/**
 * おしらせの一覧と1件の画面の動き(docs/specs/news.md)。依頼への返事と、ほかのメンバーの変更の反映。
 * 品目の差分は持たず、変わったら画面ごと読み直す。
 */
export function useNews(groupId: string, source: () => { liveEpoch: number; loadedAt: number }) {
  const router = useRouter();
  const clientId = crypto.randomUUID();
  const reload = async () => {
    await router.refresh({ viewTransition: false });
  };
  const refresh = () => reload().catch(() => undefined);

  let live: ReturnType<typeof startGroupLive> | undefined;
  onMounted(() => {
    live = startGroupLive({
      groupId,
      liveEpoch: source().liveEpoch,
      clientId,
      onItems: () => {
        forgetPages();
        void refresh();
      },
      reload,
      stale: isStale(source().loadedAt),
    });
  });
  onBeforeUnmount(() => live?.stop());
  watch(
    () => source().liveEpoch,
    (next) => live?.updateEpoch(next),
  );

  return { clientId, ...useRequestReply(requestApi(groupId, clientId), router, refresh) };
}
