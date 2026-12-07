import { useRouter } from "@void/vue";
import { onBeforeUnmount, onMounted, watch } from "vue";
import { startGroupLive } from "./list/live";
import { forgetPages } from "./navCache";

/** これより前に読んだデータ(先読み)で出した画面は、購読した後に読み直す(リストの画面と同じ)。 */
const STALE_AFTER_MS = 2000;
const isStale = (loadedAt: number) => Date.now() - loadedAt > STALE_AFTER_MS;

/**
 * ほかのメンバーの変更の反映。おしらせと料理・食材の画面で使う。品目の差分は持たず、変わったら画面ごと読み直す。
 * アプリに戻ったときにも読み直す(startGroupLive)。
 */
export function useGroupReload(
  groupId: string,
  source: () => { liveEpoch: number; loadedAt: number },
) {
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

  return { router, clientId, refresh };
}
