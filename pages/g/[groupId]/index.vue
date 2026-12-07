<script setup lang="ts">
import { useParams, useRouter } from "@void/vue";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import AppBottomSheet from "../../../src/client/components/AppBottomSheet.vue";
import AppButton from "../../../src/client/components/AppButton.vue";
import AppHeader from "../../../src/client/components/AppHeader.vue";
import AppIcon from "../../../src/client/components/AppIcon.vue";
import AppPillTabs from "../../../src/client/components/AppPillTabs.vue";
import EmptyState from "../../../src/client/components/EmptyState.vue";
import GroupSwitcher from "../../../src/client/components/GroupSwitcher.vue";
import { reportGroupError } from "../../../src/client/groupErrors";
import ItemComposer from "../../../src/client/list/ItemComposer.vue";
import ItemActions from "../../../src/client/list/ItemActions.vue";
import ItemEditor from "../../../src/client/list/ItemEditor.vue";
import ItemMenu from "../../../src/client/list/ItemMenu.vue";
import RequestBandActions from "../../../src/client/list/RequestBandActions.vue";
import RequestBanner from "../../../src/client/list/RequestBanner.vue";
import RequestSheet from "../../../src/client/list/RequestSheet.vue";
import { useRequests } from "../../../src/client/list/useRequests";
import { useHighlight } from "../../../src/client/list/highlight";
import { keepBox, retire, useLingeringItem } from "../../../src/client/list/leaving";
import { menuReturnTarget, nextRowId, undoAction } from "../../../src/client/list/rowFocus";
import ToBuyRow from "../../../src/client/list/ToBuyRow.vue";
import { trackKeyboardInset } from "../../../src/client/keyboardInset";
import { itemsApi } from "../../../src/client/list/api";
import { startGroupLive } from "../../../src/client/list/live";
import { forgetPages } from "../../../src/client/navCache";
import {
  aiPlacementMessage,
  formatQuantity,
  groupToBuy,
  purchasedItems,
  shownStoreName,
  storeHeadingEn,
} from "../../../src/client/list/model";
import type { ItemEditorSection } from "../../../src/client/list/model";
import { createListState } from "../../../src/client/list/state";
import { suggestItems } from "../../../src/client/list/suggest";
import type { Undo } from "../../../src/client/list/state";
import { showToast, updateToast } from "../../../src/client/toast";
import type { Item } from "../../../src/shared/items";
import type { AddItemRequest } from "../../../src/shared/schemas";
import { jstTime } from "../../../src/shared/time";
import type { Unit } from "../../../src/shared/units";
import type { Props } from "./index.server";

const props = defineProps<Props>();
const params = useParams<"/g/[groupId]">();
const router = useRouter();

/** この画面の id。品目の API に付け、自分の操作の通知を見分ける(設計 §7.2)。 */
const clientId = crypto.randomUUID();
const list = createListState(
  props.items,
  () => ({ memory: props.memory, stores: props.stores }),
  itemsApi(params.groupId, clientId),
  (error) => void reportGroupError(error, router, "保存できませんでした"),
);
// 画面を読み直したら(reportGroupError・ほかのメンバーの変更)、サーバーの今の品目に入れ替える。
watch(
  () => props.items,
  (items) => list.reset(items),
);

// ほかのメンバーの変更を、画面が前面にある間だけ受ける(F-3.10・設計 §7.1)。
let live: ReturnType<typeof startGroupLive> | undefined;
/** これより前に読んだデータ(先読み)で出した画面は、購読した後に読み直す。端末とサーバーの時計のずれも見込む。 */
const STALE_AFTER_MS = 2000;
onMounted(() => {
  live = startGroupLive({
    groupId: params.groupId,
    liveEpoch: props.liveEpoch,
    clientId,
    // ほかのメンバーの変更は、先読みした履歴などにも入っていないので、先読みを捨てる。
    onItems: (items) => {
      list.receive(items);
      forgetPages();
    },
    // 読み直した品目は watch で list に入り、その後に読み直す間の通知を当てる。同じ画面なので切り替えの動きは付けない。
    reload: async () => {
      await router.refresh({ viewTransition: false });
      await nextTick();
    },
    stale: Date.now() - props.loadedAt > STALE_AFTER_MS,
  });
});
onBeforeUnmount(() => live?.stop());

// 入力中にスクロールしても、入力欄をキーボードの上に留める(app.css の --keyboard-inset)。
let stopKeyboardInset: (() => void) | undefined;
onMounted(() => {
  stopKeyboardInset = trackKeyboardInset();
});
onBeforeUnmount(() => stopKeyboardInset?.());
watch(
  () => props.liveEpoch,
  (next) => live?.updateEpoch(next),
);

type Tab = "to-buy" | "purchased";
const tab = ref<Tab>("to-buy");

/** 購入済みにして、行を畳むまでの品目(F-3.5)。450ms はチェックと取り消し線を見せる時間(設計 §6.6)。 */
const leaving = reactive(new Set<string>());
const timers = new Set<ReturnType<typeof setTimeout>>();
onBeforeUnmount(() => timers.forEach(clearTimeout));
const CHECKED_MS = 450;

/** 購入済みにしたが、まだ畳んでいない品目。取り消して買うものに戻したら外れる。 */
const checkedIds = computed(
  () =>
    new Set(
      list.items.value.flatMap((item) =>
        leaving.has(item.id) && item.status === "purchased" ? [item.id] : [],
      ),
    ),
);
const isChecked = (item: Item) => checkedIds.value.has(item.id);
const groups = computed(() =>
  groupToBuy(
    list.items.value.flatMap((item) => {
      if (!requests.shows(item)) {
        return [];
      }
      return [isChecked(item) ? { ...item, status: "to_buy" as const } : item];
    }),
    props.stores,
  ),
);

// 「これ買ってきて」の依頼(docs/specs/web-push.md)。選ぶ状態・送るシート・通知から開いたときの帯。
const requests = useRequests({
  groupId: params.groupId,
  clientId,
  source: () => props,
  items: list.items,
  // 購入済みにして畳むのを待っている行は、もう頼めないので外す。
  shownIds: () =>
    groups.value.flatMap((group) =>
      group.items.flatMap((item) => (isChecked(item) ? [] : [item.id])),
    ),
  router,
});
const { selecting, banner } = requests;
/** 「頼む」を出すか。頼める相手がいて、買うものがあり、まだ選んでいないとき。 */
const canStartRequest = computed(
  () =>
    requests.canRequest.value && tab.value === "to-buy" && toBuyCount.value > 0 && !selecting.value,
);
watch(tab, () => requests.stopSelecting());
const purchased = computed(() => purchasedItems(list.items.value));
const toBuyCount = computed(() => list.items.value.filter((i) => i.status === "to_buy").length);
const tabs = computed(() => [
  { id: "to-buy" as const, label: "買うもの", count: toBuyCount.value },
  { id: "purchased" as const, label: "購入済み", count: purchased.value.length },
]);

/** 品目の操作を知らせる。取り消したら、rowId の行へフォーカスを置く(rowFocus.ts)。 */
const toast = (message: string, undo: Undo | undefined, rowId: string | null) =>
  showToast(message, undoAction(undo, rowId));

// 足した行と、AI が売り場を決めた行を、少しの間だけ地の色で示す(highlight.ts)。
const { highlightedId, highlight } = useHighlight();

/** 品目を足す。保存された品目(失敗したら undefined)を待てるよう返す。 */
function add(request: AddItemRequest) {
  const added = list.add(request);
  const { prediction, done } = added;
  const { row, merged } = prediction;
  // AI の返事より先に取り消したら、返事が来ても知らせない。取り消した行の売り場を伝えることになるため。
  let undone = false;
  const undo = () => {
    undone = true;
    added.undo();
  };
  tab.value = "to-buy";
  highlight(row.id);
  const action = undoAction(undo, merged ? row.id : null);
  const shown = showToast(
    merged
      ? `「${row.name}」を${formatQuantity(row.quantity, row.unit)}にしました`
      : `「${row.name}」を${shownStoreName(row, props.stores)}に追加しました`,
    action,
  );
  // AI が売り場を決めたら、追加した本人にだけ知らせる(F-5.4)。取り消しはそのまま使える。
  // 追加のトーストがまだ出ていれば、そのリボンの文言だけを言い換える。出し直すとリボンが2枚重なる。
  void done.then((saved) => {
    const message = aiPlacementMessage(request.id, saved, props.stores);
    if (message && saved && !undone) {
      updateToast(shown, message, action);
      highlight(saved.id);
    }
  });
  return done;
}

function buy(item: Item) {
  if (isChecked(item)) {
    return;
  }
  const undo = list.setStatus(item.id, "purchased");
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    leaving.add(item.id);
    const timer = setTimeout(() => {
      leaving.delete(item.id);
      timers.delete(timer);
    }, CHECKED_MS);
    timers.add(timer);
  }
  toast(`「${item.name}」を購入済みにしました`, undo, item.id);
}

function unbuy(item: Item) {
  toast(`「${item.name}」を買うものに戻しました`, list.setStatus(item.id, "to_buy"), item.id);
}

// 「…」で開いている品目(F-4.5)。まず3行のメニュー(ItemActions)を出し、選んだ部分だけを編集する。スマホはシートの中で切り替え、PC は中央のダイアログを開く。
const editingId = ref<string | null>(null);
const editing = useLingeringItem(list.items, editingId, () => closeEditor());
const sheetOpen = ref(false);
type SheetView = "actions" | ItemEditorSection;
const sheetView = ref<SheetView>("actions");
const SHEET_TITLE_EN: Record<SheetView, string> = {
  actions: "EDIT ITEM",
  quantity: "QUANTITY",
  move: "MOVE",
};
const menu = useTemplateRef<InstanceType<typeof ItemMenu>>("menu");
let menuOpener: HTMLElement | null = null;
// 閉じたらフォーカスを戻す「…」の品目(screen-rules §9)。消したら、その位置に繰り上がる行。
let returnId: string | null = null;
const returnFocus = () => menuReturnTarget(returnId);

async function openEditor(item: Item, opener: HTMLElement) {
  editingId.value = item.id;
  returnId = item.id;
  sheetView.value = "actions";
  menuOpener = opener;
  if (window.matchMedia("(min-width: 1024px)").matches) {
    // 中身を描いてから開く。開くときにメニューの高さで置き場所を決め、最初のボタンにフォーカスを移すため。
    await nextTick();
    menu.value?.open(opener);
  } else {
    sheetOpen.value = true;
  }
}

/**
 * メニューで選んだ部分を出す。スマホは開いているシートの中身を切り替える。
 * PC はメニューを閉じてダイアログを開く。閉じたらフォーカスが「…」へ戻るよう、先に戻しておく。
 */
function openSection(section: ItemEditorSection) {
  if (!sheetOpen.value) {
    menu.value?.close();
    menuOpener?.focus();
  }
  sheetView.value = section;
  sheetOpen.value = true;
}

function closeEditor() {
  sheetOpen.value = false;
  menu.value?.close();
}

function setQuantity(item: Item, quantity: number, unit: Unit = item.unit) {
  list.setQuantity(item.id, quantity, unit);
}

function move(item: Item, storeId: string | null, storeName: string) {
  closeEditor();
  toast(`「${item.name}」を${storeName}に移しました`, list.move(item.id, storeId), item.id);
}

function remove(item: Item) {
  returnId = nextRowId(groups.value, item.id);
  closeEditor();
  toast(`「${item.name}」を消しました`, list.remove(item.id), item.id);
}

/** 候補(F-3.2)。いまの品目を見て「リストにあり」を決める。 */
const suggest = (query: string) =>
  suggestItems(query, {
    memory: props.memory,
    purchases: props.purchases,
    items: list.items.value,
    stores: props.stores,
  });

const composer = useTemplateRef<InstanceType<typeof ItemComposer>>("composer");
</script>

<!-- B1 / D1。スマホは入力欄をタブのすぐ上に固定し、PC はタブの横に置く。 -->
<template>
  <!-- 頼むモードの間は帯を黒にし、見出しも替えて、いつものリストでないことを伝える。 -->
  <AppHeader
    :band="selecting ? 'ink' : 'pink'"
    :band-title="selecting ? 'REQUEST' : 'LIST'"
    :title="selecting ? '頼む品目をえらぶ' : '買い物リスト'"
  >
    <div class="lg:hidden">
      <Transition
        mode="out-in"
        enter-active-class="transition duration-200 ease-out motion-reduce:transition-none"
        enter-from-class="translate-y-2 opacity-0"
        leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
        leave-to-class="opacity-0"
      >
        <RequestBandActions
          v-if="selecting"
          show="mode"
          :all-selected="requests.allSelected.value"
          @cancel="requests.stopSelecting"
          @toggle-all="requests.toggleAll"
        />
        <GroupSwitcher v-else :group-id="params.groupId" variant="band" />
      </Transition>
    </div>
    <!-- 「頼む！」は帯の右下に、帯の端からはみ出して置く。スマホは行の長押しでも頼むモードに入れる。
         モードの間の操作は、スマホは上(グループの切り替えの場所)に、PC はここに出す。 -->
    <template #aside>
      <RequestBandActions
        :show="canStartRequest ? 'start' : selecting ? 'mode' : 'none'"
        :all-selected="requests.allSelected.value"
        :class="selecting && 'max-lg:hidden'"
        @start="requests.startSelecting()"
        @cancel="requests.stopSelecting"
        @toggle-all="requests.toggleAll"
      />
    </template>
  </AppHeader>

  <!-- PC の頼むモードでは、下に固定したバーに最後の行が隠れないよう、下を広く空ける。 -->
  <main
    :class="selecting ? 'lg:pb-32' : 'lg:pb-8'"
    class="flex flex-1 flex-col gap-6 pt-8 lg:flex-row lg:flex-wrap lg:content-start lg:items-start lg:px-8"
  >
    <!-- 幅は中のカードで抑える。この箱に max-w を付けると、空いた右側にタブと入力欄が入り込む。 -->
    <div v-if="banner" class="basis-full px-4 lg:px-0">
      <RequestBanner
        class="lg:max-w-2xl"
        v-model:only-this="requests.onlyThis.value"
        :request="banner"
        :busy="requests.replying.value"
        @accept="requests.accept"
        @thank="requests.thank"
        @close="requests.closeBanner"
      />
    </div>

    <!-- PC では入力欄(h-input)と同じ高さにし、タブを上下の中央にそろえる。 -->
    <AppPillTabs v-model="tab" :tabs="tabs" class="px-4 lg:h-input lg:items-center lg:px-0" />

    <!-- タブバーの上端(タブバーの上の余白・押せる高さ・下の余白)に下端を合わせて貼り付ける。
         PC は xl より狭いとタブの次の段に、xl からはタブの横に置く。並ぶかどうかを入る幅に任せると、タブの文字の幅で
         決まり、Web フォントが届く前後で入れ替わって、下の売り場が跳ねる(1280px で起きた)。xl より狭いときの幅は中で
         抑える(この箱に max-w を付けると、また入る幅で並んでしまう)。
         flex の子は static でも z-index が効くので、PC では帯(z-10)より下、候補と「×N」の欄を重ねる売り場より上の z-1 にする。
         PC の頼むモードでは、どこまでスクロールしても「頼む」を押せるよう、サイドバー(w-62)の右の下端に固定する。 -->
    <div
      data-composer
      data-above-tabbar
      :class="
        selecting
          ? 'lg:fixed lg:right-0 lg:bottom-0 lg:left-62 lg:rounded-none lg:border-t-control lg:border-ink lg:px-8 lg:py-4'
          : 'lg:static lg:z-1 lg:order-none lg:mt-0 lg:min-w-0 lg:basis-full lg:rounded-none lg:bg-transparent lg:p-0 xl:max-w-2xl xl:flex-1'
      "
      class="sticky bottom-[calc(var(--spacing)*3+var(--spacing-touch)+var(--spacing-safe-bottom))] z-10 order-last mt-auto rounded-t-sheet bg-surface px-4 py-3"
    >
      <ItemComposer
        v-show="!selecting"
        ref="composer"
        :suggest="suggest"
        class="lg:max-w-2xl"
        @add="add"
      />
      <!-- 頼むモードの間は、入力欄の代わりに選んだ数と「頼む」を出す。下からせり上がり、数は増えるたびにポンと弾む。 -->
      <Transition
        enter-active-class="transition-[opacity,translate] duration-300 ease-spring motion-reduce:transition-none"
        enter-from-class="translate-y-4 opacity-0"
      >
        <div
          v-if="selecting"
          class="flex min-h-input items-center gap-3 lg:justify-center lg:gap-8"
        >
          <p role="status" class="flex min-w-0 flex-1 items-baseline gap-1 text-title lg:flex-none">
            <span
              :key="requests.selectedIds.value.length"
              class="inline-block text-numeral animate-pop motion-reduce:animate-none"
            >
              {{ requests.selectedIds.value.length }}
            </span>
            品を選択中
          </p>
          <button
            type="button"
            :disabled="requests.selectedIds.value.length === 0"
            class="group inline-flex min-h-touch items-center gap-3 rounded-pill bg-ink py-2 pr-2 pl-6 text-title lg:min-h-input lg:w-60 lg:justify-between lg:pr-3 lg:pl-8 text-ink-inverse transition-[scale,background-color] duration-150 ease-spring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink active:scale-95 disabled:bg-disabled disabled:text-ink-muted motion-reduce:transition-none"
            @click="requests.sheetOpen.value = true"
          >
            頼む
            <span
              class="inline-flex size-8 items-center justify-center rounded-full bg-surface text-ink transition-transform duration-200 ease-spring group-enabled:group-hover:translate-x-0.5 motion-reduce:transition-none"
            >
              <AppIcon name="arrow-right" :size="16" />
            </span>
          </button>
        </div>
      </Transition>
    </div>

    <!-- PC は売り場のカードを横に並べる。スマホでは囲みを無いものとして扱う。
         カードの列の数は、この囲みの幅で決める(@container)。1列が 370px ほどを下回ると、
         −/＋ の横で品目名が4文字ほどで折り返すので、列を増やさない。 -->
    <div class="contents lg:block lg:min-w-0 lg:basis-full lg:@container">
      <section
        v-if="tab === 'to-buy'"
        id="to-buy-panel"
        data-collapse-tail="page"
        role="tabpanel"
        aria-labelledby="to-buy-tab"
        class="relative isolate flex basis-full flex-col gap-6 px-4 lg:grid lg:items-start lg:px-0 @3xl:grid-cols-2 @6xl:grid-cols-3"
      >
        <!-- relative は、消えていくまとまりを流れから外して置くための基準。
           isolate は、下のまとまりに付ける重なりの層をこの中に閉じるため。売り場が増えても、
           貼り付いた入力欄(z-10)より上に出ないようにする。 -->
        <!-- 売り場のまとまりごと出入りする動き。AI が売り場を決めると、行は「その他」から別の見出しの下へ動き、
           品目の無くなった「その他」は消える。入れ替えを一息の動きに見せるため、まとまりは薄くなってから消し、
           その間に下のまとまりは transform でずれる(screen-rules §7)。 -->
        <TransitionGroup
          enter-active-class="transition-[opacity,translate] duration-250 ease-out motion-reduce:transition-none"
          enter-from-class="translate-y-3 opacity-0"
          leave-active-class="absolute transition-opacity duration-250 motion-reduce:transition-none"
          leave-to-class="opacity-0"
          move-class="transition-transform duration-250 motion-reduce:transition-none"
          @before-leave="keepBox"
        >
          <!-- 上のまとまりを上の層に置く。ずれている間、下のまとまりの見出しが、品目の増えたカードの上に乗らないように。
             ずれる間は transform が付いて、まとまりごとに重なりの層ができるので、層はまとまりに持たせる。 -->
          <section
            v-for="(group, index) in groups"
            :key="group.storeId ?? 'other'"
            :aria-labelledby="`store-${group.storeId ?? 'other'}`"
            :style="{ zIndex: groups.length - index }"
            class="flex flex-col gap-3"
          >
            <div class="flex flex-col items-center lg:flex-row lg:items-baseline lg:gap-3">
              <span
                v-if="storeHeadingEn(group)"
                aria-hidden="true"
                class="text-section-title lg:text-compact-title"
              >
                {{ storeHeadingEn(group) }}
              </span>
              <h2 :id="`store-${group.storeId ?? 'other'}`" class="text-title">
                {{ group.name }}
              </h2>
              <span class="font-display text-title text-ink-muted max-lg:hidden lg:ml-auto">
                {{ group.items.length }}
              </span>
            </div>
            <!-- 入ってくる行はふわっと出す。別の売り場から動いてきた行も、ここに現れるので同じ動きになる。
               duration は ! を付ける。行そのものが地の色の 500ms の transition を持っていて(ToBuyRow)、
               付けないと出入りの 250ms がその 500ms に負ける(2026-12-03 に実測)。 -->
            <TransitionGroup
              tag="ul"
              class="relative rounded-card bg-surface px-4"
              enter-active-class="transition-[opacity,translate] duration-250! ease-out motion-reduce:transition-none"
              enter-from-class="translate-y-2 opacity-0"
              move-class="transition-transform duration-250! motion-reduce:transition-none"
              leave-active-class="absolute inset-x-4 transition-opacity duration-250! motion-reduce:transition-none"
              leave-to-class="opacity-0"
              @before-leave="retire"
            >
              <ToBuyRow
                v-for="item in group.items"
                :key="item.id"
                :item="item"
                :checked="isChecked(item)"
                :highlighted="highlightedId === item.id"
                :selecting="selecting"
                :selected="requests.selected.has(item.id)"
                :request-label="requests.labels.value.get(item.id)"
                :selectable="requests.canRequest.value && !selecting"
                @buy="buy(item)"
                @select="requests.toggle(item.id)"
                @longpress="requests.startSelecting(item.id)"
                @quantity="(quantity) => setQuantity(item, quantity)"
                @menu="(opener) => openEditor(item, opener)"
              />
            </TransitionGroup>
          </section>
        </TransitionGroup>
        <!-- 最後のまとまりが薄くなって消えるのを待ってから出す(delay)。待たないと、消えかけのまとまりに重なる。 -->
        <Transition
          enter-from-class="opacity-0"
          enter-active-class="transition-opacity delay-250 duration-250 motion-reduce:transition-none"
        >
          <EmptyState
            v-if="groups.length === 0"
            title-en="TO BUY"
            message="買うものはありません。"
            hint="入力した品目は、お店ごとにここに並びます。"
            class="col-span-full"
          >
            <button
              type="button"
              class="min-h-touch rounded-pill border-control border-ink px-6 text-title focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              @click="composer?.focus()"
            >
              品目を入力する
            </button>
          </EmptyState>
        </Transition>
      </section>

      <section
        v-else
        id="purchased-panel"
        data-collapse-tail="page"
        role="tabpanel"
        aria-labelledby="purchased-tab"
        class="flex basis-full flex-col gap-3 px-4 lg:max-w-2xl lg:px-0"
      >
        <div class="flex flex-col items-center lg:flex-row lg:items-baseline lg:gap-3">
          <span aria-hidden="true" class="text-section-title lg:text-compact-title">TODAY</span>
          <h2 class="text-title">今日買ったもの</h2>
        </div>
        <ul v-if="purchased.length > 0" class="rounded-card bg-surface px-4">
          <li
            v-for="item in purchased"
            :key="item.id"
            :data-item-id="item.id"
            class="border-b border-line last:border-b-0"
          >
            <button
              type="button"
              :aria-label="`${item.name}を買うものに戻す`"
              class="flex min-h-row w-full items-center gap-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              @click="unbuy(item)"
            >
              <span
                class="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-turquoise text-ink"
              >
                <AppIcon name="check" :size="16" />
              </span>
              <span class="min-w-0 flex-1 text-item text-ink-muted line-through">{{
                item.name
              }}</span>
              <span v-if="item.purchasedAt" class="font-display text-title text-ink-muted">
                {{ jstTime(item.purchasedAt) }}
              </span>
            </button>
          </li>
        </ul>
        <EmptyState
          v-else
          message="今日買ったものはありません。"
          hint="「買うもの」でチェックした品目が、ここに並びます。"
        />
        <p v-if="purchased.length > 0" class="text-caption text-ink-muted">
          押すと「買うもの」に戻ります。
        </p>
      </section>
    </div>
  </main>

  <AppBottomSheet
    v-model:open="sheetOpen"
    :view="sheetView"
    :return-focus="returnFocus"
    :title-en="SHEET_TITLE_EN[sheetView]"
    :title="editing?.name ?? ''"
  >
    <template v-if="editing">
      <ItemActions
        v-if="sheetView === 'actions'"
        :item="editing"
        :stores="stores"
        @edit="openSection"
        @remove="editing && remove(editing)"
      />
      <template v-else>
        <p v-if="sheetView === 'move'" class="text-body">
          いまは「{{ shownStoreName(editing, stores) }}」に入っています。
        </p>
        <ItemEditor
          :item="editing"
          :stores="stores"
          :group-id="params.groupId"
          :section="sheetView"
          @quantity="(quantity, unit) => editing && setQuantity(editing, quantity, unit)"
          @move="(storeId, name) => editing && move(editing, storeId, name)"
        />
      </template>
    </template>
    <AppButton
      variant="secondary"
      :label="sheetView === 'quantity' ? '閉じる' : 'キャンセル'"
      @click="sheetOpen = false"
    />
  </AppBottomSheet>

  <RequestSheet
    v-model:open="requests.sheetOpen.value"
    :members="members"
    :count="requests.selectedIds.value.length"
    :busy="requests.sending.value"
    @send="requests.send"
  />

  <ItemMenu
    ref="menu"
    :return-focus="returnFocus"
    @closed="editingId = sheetOpen ? editingId : null"
  >
    <ItemActions
      v-if="editing"
      :item="editing"
      :stores="stores"
      @edit="openSection"
      @remove="editing && remove(editing)"
    />
  </ItemMenu>
</template>
