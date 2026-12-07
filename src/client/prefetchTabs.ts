import { useNavigation, useRouter } from "@void/vue";
import { onBeforeUnmount, onMounted, watch } from "vue";
import { NAV_DESTINATIONS } from "./nav";
import { onPagesForgotten } from "./navCache";

/** データを変えた直後は続けて変えることが多い(買い物中のチェック)。落ち着いてから先読みし直す。 */
const REFETCH_AFTER_CHANGE_MS = 1500;

/**
 * グループの中で、いま開いていないタブ(料理・リスト・おしらせ・履歴)のデータを先に読んでおく。
 * タブを押した時に loader の返事を待たずに画面を出すため。
 *
 * - 読み直すのは、ページを移り終えた時・画面が前面に戻った時・データを変えて先読みを捨てた後。
 * - 先読みしたデータは Void のキャッシュに 30 秒だけ置く(vite.config.ts の prefetch.cacheFor)。
 *   古いデータを出して裏で読み直す使い方はしない。Void は読み直した結果を今の画面に当てず、次の遷移まで使わないため。
 * - 回線の節約(Save-Data)を頼まれていれば読まない。
 */
export function usePrefetchTabs(groupId: () => string) {
  const router = useRouter();
  const navigation = useNavigation();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function prefetchOthers() {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    if (connection?.saveData || document.visibilityState !== "visible") {
      return;
    }
    const here = window.location.pathname;
    for (const dest of NAV_DESTINATIONS) {
      const href = dest.href(groupId());
      if (href !== here) {
        router.prefetch(href).catch(() => undefined);
      }
    }
  }

  function prefetchLater(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(prefetchOthers, ms);
  }

  function onVisibilityChange() {
    if (document.visibilityState === "visible") {
      prefetchOthers();
    }
  }

  let stopForgotten: (() => void) | undefined;
  onMounted(() => {
    prefetchOthers();
    document.addEventListener("visibilitychange", onVisibilityChange);
    stopForgotten = onPagesForgotten(() => prefetchLater(REFETCH_AFTER_CHANGE_MS));
  });
  watch(
    () => navigation.state,
    (state) => state === "idle" && prefetchOthers(),
  );
  onBeforeUnmount(() => {
    clearTimeout(timer);
    stopForgotten?.();
    document.removeEventListener("visibilitychange", onVisibilityChange);
  });
}
