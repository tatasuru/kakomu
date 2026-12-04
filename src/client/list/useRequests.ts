import type { useRouter } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed, onMounted, reactive, ref, watch } from "vue";
import type { Ref } from "vue";
import type { Item } from "../../shared/items";
import type { ListRequest, RequestMember } from "../../shared/requests";
import { reportGroupError } from "../groupErrors";
import { usePush } from "../push";
import { showToast } from "../toast";
import { requestApi } from "./requestApi";
import { requestLabels, sentMessage } from "./requests";

type Source = {
  requests: ReadonlyArray<ListRequest>;
  members: ReadonlyArray<RequestMember>;
  focusRequestId: string | null;
};

/**
 * リストの画面の依頼(docs/specs/web-push.md の「画面」)。選ぶ状態、送るシート、通知から開いたときの帯。
 * 依頼を書いたら画面を読み直す。品目の request_id と依頼の一覧はサーバーが決めるため(自分の操作の通知は受けない)。
 */
export function useRequests(options: {
  groupId: string;
  clientId: string;
  source: () => Source;
  items: Ref<ReadonlyArray<Item>>;
  /** いま画面に並んでいる買うものの id(売り場ごとの並び順)。 */
  shownIds: () => ReadonlyArray<string>;
  router: ReturnType<typeof useRouter>;
}) {
  const { groupId, router } = options;
  const api = requestApi(groupId, options.clientId);
  // 書いた後の読み直し。失敗しても、書いたことは成功のまま(live の読み直しと同じく握る)。
  const refresh = () => router.refresh({ viewTransition: false }).catch(() => undefined);

  // 自分の端末の通知がオフなら、送った後に「返事を通知で受け取る」を添える。確かめるのは送った後だけ。
  const push = usePush();

  /** 頼める相手がいるか。1人のグループでは頼めない。 */
  const canRequest = computed(() => options.source().members.length > 0);
  const labels = computed(() => requestLabels(options.items.value, options.source().requests));

  const selecting = ref(false);
  const selected = reactive(new Set<string>());
  // 選んだ品目のうち、今も買うものにあるもの(ほかの人が買った・消したものは外す)。並びは画面の順。
  const selectedIds = computed(() => options.shownIds().filter((id) => selected.has(id)));
  // 画面から消えた品目(買われた・消された)は選択からも外す。買うものに戻したときに、選んだまま戻らないように。
  // 見張り始めるのは描いた後。shownIds は画面の groups を読み、groups はこの関数の返り値(shows)を使うため、
  // ここで読むと、まだ返していない値を読むことになる。
  onMounted(() =>
    watch(
      () => options.shownIds(),
      (ids) => {
        const shown = new Set(ids);
        for (const id of selected) {
          if (!shown.has(id)) {
            selected.delete(id);
          }
        }
      },
    ),
  );

  function startSelecting(itemId?: string) {
    if (!canRequest.value) {
      return;
    }
    selecting.value = true;
    if (itemId) {
      selected.add(itemId);
    }
  }

  function stopSelecting() {
    selecting.value = false;
    selected.clear();
  }

  function toggle(itemId: string) {
    if (!selected.delete(itemId)) {
      selected.add(itemId);
    }
  }

  /** 画面に並んでいる買うものを、すべて選んでいるか。 */
  const allSelected = computed(
    () => selectedIds.value.length > 0 && selectedIds.value.length === options.shownIds().length,
  );

  /** 帯の「ぜんぶ選ぶ」。画面に並んでいる買うものを全部選ぶ。すでに全部選んでいたら、全部外す。 */
  function toggleAll() {
    if (allSelected.value) {
      selected.clear();
      return;
    }
    for (const id of options.shownIds()) {
      selected.add(id);
    }
  }

  const sheetOpen = ref(false);
  const sending = ref(false);

  async function send(to: string | null, message: string) {
    const itemIds = selectedIds.value;
    if (itemIds.length === 0 || sending.value) {
      return;
    }
    sending.value = true;
    try {
      await api.send({ itemIds, to, message: message.trim() || undefined });
    } catch (error) {
      sending.value = false;
      await reportGroupError(error, router, "送れませんでした");
      return;
    }
    const toName = options.source().members.find((member) => member.userId === to)?.name;
    sheetOpen.value = false;
    stopSelecting();
    sending.value = false;
    await push.refresh().catch(() => undefined);
    showToast(
      sentMessage(toName ?? null),
      push.state.value === "off"
        ? {
            label: "返事を通知で受け取る",
            run: () => void router.visit(routeUrl("/g/[groupId]/members", { params: { groupId } })),
          }
        : undefined,
    );
    await refresh();
  }

  // 通知から開いた依頼の帯。閉じたら URL の ?request= も外す(読み直しても出ないように)。
  const focusId = ref(options.source().focusRequestId);
  watch(
    () => options.source().focusRequestId,
    (id) => (focusId.value = id),
  );
  const banner = computed(
    () => options.source().requests.find((request) => request.id === focusId.value) ?? null,
  );
  const onlyThis = ref(false);
  const replying = ref(false);

  function closeBanner() {
    focusId.value = null;
    onlyThis.value = false;
    const url = new URL(location.href);
    url.searchParams.delete("request");
    history.replaceState(history.state, "", url);
  }

  async function reply(kind: "accept" | "thank") {
    const request = banner.value;
    if (!request || replying.value) {
      return;
    }
    replying.value = true;
    try {
      await (kind === "accept" ? api.accept(request.id) : api.thank(request.id));
    } catch (error) {
      await reportGroupError(error, router, "送れませんでした");
      return;
    } finally {
      replying.value = false;
    }
    showToast(kind === "accept" ? "引き受けました" : "ありがとうを送りました");
    await refresh();
  }

  /** 帯で「この依頼の品目だけ見る」にしているとき、出す品目か。全部買われた依頼では絞らない(切り替えも出さない)。 */
  const shows = (item: Item) =>
    !onlyThis.value || !banner.value || banner.value.done || item.requestId === banner.value.id;

  return {
    canRequest,
    labels,
    selecting,
    selected,
    selectedIds,
    startSelecting,
    stopSelecting,
    toggle,
    allSelected,
    toggleAll,
    sheetOpen,
    sending,
    send,
    banner,
    onlyThis,
    replying,
    closeBanner,
    accept: () => reply("accept"),
    thank: () => reply("thank"),
    shows,
  };
}
