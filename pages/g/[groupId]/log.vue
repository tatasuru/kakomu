<script setup lang="ts">
import { useParams, useRouter } from "@void/vue";
import { fetch } from "void/client";
import { routeUrl } from "void/routes";
import { computed, ref, shallowRef, watch } from "vue";
import AppButton from "../../../src/client/components/AppButton.vue";
import AppHeader from "../../../src/client/components/AppHeader.vue";
import AppPillTabs from "../../../src/client/components/AppPillTabs.vue";
import EmptyState from "../../../src/client/components/EmptyState.vue";
import LoadMore from "../../../src/client/components/LoadMore.vue";
import DishLink from "../../../src/client/dish/DishLink.vue";
import { reportGroupError } from "../../../src/client/groupErrors";
import AddAgainButton from "../../../src/client/list/AddAgainButton.vue";
import { itemsApi } from "../../../src/client/list/api";
import { formatQuantity } from "../../../src/client/list/model";
import { createListState } from "../../../src/client/list/state";
import { showToast } from "../../../src/client/toast";
import type { CookedDish } from "../../../src/shared/dish";
import { LEFT_MEMBER_NAME } from "../../../src/shared/log";
import type { CookedLog, LogItem, PurchaseLog } from "../../../src/shared/log";
import { jstDotDate, jstTime, jstWeekdayEn } from "../../../src/shared/time";
import type { Props } from "./log.server";

const props = defineProps<Props>();
const params = useParams<"/g/[groupId]">();
const router = useRouter();
const listHref = routeUrl("/g/[groupId]", { params: { groupId: params.groupId } });

// 「もっと見る」で足した分も持つ。断られて画面を読み直したら(reportGroupError)、最初の1回分に戻す。
const bought = shallowRef<PurchaseLog>({ days: props.days, nextBefore: props.nextBefore });
const cooked = shallowRef<CookedLog>({ dishes: props.dishes, nextDish: props.nextDish });
watch(
  () => props.days,
  () => {
    bought.value = { days: props.days, nextBefore: props.nextBefore };
    cooked.value = { dishes: props.dishes, nextDish: props.nextDish };
  },
);

async function loadMoreBought() {
  const { days, nextBefore } = bought.value;
  const next = await fetch("/api/g/[groupId]/log", {
    params: { groupId: params.groupId },
    query: { before: String(nextBefore) },
  });
  bought.value = { ...next, days: [...days, ...next.days] };
}

async function loadMoreCooked() {
  const { dishes, nextDish } = cooked.value;
  const next = await fetch("/api/g/[groupId]/dishes", {
    params: { groupId: params.groupId },
    query: { before: nextDish ?? "" },
  });
  cooked.value = { ...next, dishes: [...dishes, ...next.dishes] };
}

// もう一度リストへ(F-7.2)は、リストの画面と同じ追加の道(楽観的更新・取り消し・失敗の知らせ)を通す。
// この画面はリストを出さないので、品目と覚えた品目は空で持つ。まとめたか(F-4.4)は返事の行で決まる。
const list = createListState(
  [],
  () => ({ memory: [], stores: [] }),
  itemsApi(params.groupId),
  (error) => void reportGroupError(error, router, "リストに追加できませんでした"),
);

/** もう一度リストへ(F-7.2)。保存できたかを返す。失敗のトーストは onError が出す。 */
function addAgain(item: LogItem) {
  const { undo, done } = list.add({
    id: crypto.randomUUID(),
    name: item.name,
    quantity: item.quantity,
    unit: item.unit,
  });
  showToast(`「${item.name}」をリストに追加しました`, { label: "取り消す", run: undo });
  return done.then((saved) => saved !== undefined);
}

const buyer = (item: LogItem) => item.purchasedBy ?? LEFT_MEMBER_NAME;

// スマホは「買ったもの / 作った料理」をタブで切り替え、PC(lg 以上)は左右に並べてタブを出さない(キャンバス B4・D3)。
type Tab = "bought" | "cooked";
const tab = ref<Tab>(props.openCooked ? "cooked" : "bought");
const tabs = computed(() => [
  {
    id: "bought" as const,
    label: "買ったもの",
    count: bought.value.days.reduce((n, d) => n + d.items.length, 0),
  },
  { id: "cooked" as const, label: "作った料理", count: cooked.value.dishes.length },
]);

/** 買ったものも作った料理も無いか。PC で2つの空の枠の高さをそろえるのに使う。 */
const bothEmpty = computed(
  () => bought.value.days.length === 0 && cooked.value.dishes.length === 0,
);

const dishHref = routeUrl("/g/[groupId]/dish", { params: { groupId: params.groupId } });

/** また作る(F-7.3)。料理からの画面を、料理名と人数を入れた状態で開く。AI は人が「材料を調べる」を押すまで呼ばない。 */
const cookAgainHref = (dish: CookedDish) =>
  routeUrl("/g/[groupId]/dish", {
    params: { groupId: params.groupId },
    query: { dish: dish.dishName, servings: String(dish.servings) },
  });
</script>

<!-- B4 / D3。スマホはタブで切り替え、PC は買ったものと作った料理を左右に並べる。 -->
<template>
  <AppHeader band="sky" band-title="LOG" title="履歴" />

  <!-- PC で両方とも空のときは、2つの枠の高さをそろえる。main を中身の高さにして列を高いほうに伸ばし、枠を列の下まで広げる。
       片方に中身があるときは伸ばさない(長い履歴の横に、縦長の枠が出るため)。 -->
  <main
    :class="bothEmpty ? 'lg:flex-none lg:items-stretch' : 'lg:items-start'"
    class="flex flex-1 flex-col gap-6 px-4 pt-8 pb-8 lg:flex-row lg:gap-8 lg:px-8"
  >
    <AppPillTabs v-model="tab" :tabs="tabs" class="lg:hidden" />

    <!-- 見出しはスマホではタブと重なるので、読み上げにだけ残す。 -->
    <section
      id="bought-panel"
      role="tabpanel"
      aria-labelledby="bought-title"
      :class="{ 'max-lg:hidden': tab !== 'bought' }"
      class="flex flex-col gap-6 lg:max-w-3xl lg:min-w-0 lg:flex-1"
    >
      <div class="flex flex-col items-center max-lg:sr-only lg:flex-row lg:items-baseline lg:gap-3">
        <span aria-hidden="true" class="text-section-title lg:text-compact-title">BOUGHT</span>
        <h2 id="bought-title" class="text-title">買ったもの</h2>
      </div>

      <section
        v-for="day in bought.days"
        :key="day.dayStart"
        :aria-labelledby="`day-${day.dayStart}`"
        class="flex flex-col gap-3"
      >
        <div class="flex items-baseline justify-center gap-2 lg:justify-start lg:px-1">
          <h3 :id="`day-${day.dayStart}`" class="text-compact-title">
            {{ jstDotDate(day.dayStart) }}
          </h3>
          <span class="text-label-en text-ink-muted">
            {{ jstWeekdayEn(day.dayStart)
            }}<span class="max-lg:hidden"
              >・{{ day.items.length }} {{ day.items.length === 1 ? "ITEM" : "ITEMS" }}</span
            >
          </span>
        </div>
        <ul class="rounded-card bg-surface px-4">
          <li
            v-for="item in day.items"
            :key="item.id"
            class="flex min-h-row items-center gap-3 border-b border-line py-2 last:border-b-0"
          >
            <span class="flex min-w-0 flex-1 flex-col lg:flex-row lg:items-center lg:gap-4">
              <span class="text-item break-words lg:min-w-0 lg:flex-1">{{ item.name }}</span>
              <span class="text-caption text-ink-muted lg:hidden">
                {{ buyer(item) }}・<span class="font-display">{{ jstTime(item.purchasedAt) }}</span
                >・{{ formatQuantity(item.quantity, item.unit) }}
              </span>
              <span class="shrink-0 text-body text-ink-muted max-lg:hidden lg:w-20">
                {{ formatQuantity(item.quantity, item.unit) }}
              </span>
              <span class="shrink-0 truncate text-caption text-ink-muted max-lg:hidden lg:w-28">
                {{ buyer(item) }}
              </span>
              <span class="shrink-0 font-display text-body text-ink-muted max-lg:hidden lg:w-12">
                {{ jstTime(item.purchasedAt) }}
              </span>
            </span>
            <AddAgainButton :name="item.name" :add="() => addAgain(item)" />
          </li>
        </ul>
      </section>

      <EmptyState
        v-if="bought.days.length === 0"
        class="lg:flex-1"
        message="まだ買ったものはありません。"
        hint="購入済みにした品目が、日付ごとに残ります。"
      >
        <AppButton variant="secondary" :href="listHref" label="リストを開く" />
      </EmptyState>

      <LoadMore v-if="bought.nextBefore !== null" :load="loadMoreBought" />
    </section>

    <section
      id="cooked-panel"
      role="tabpanel"
      aria-labelledby="cooked-title"
      :class="{ 'max-lg:hidden': tab !== 'cooked' }"
      class="flex flex-col gap-6 lg:w-96 lg:shrink-0"
    >
      <div class="flex flex-col items-center max-lg:sr-only lg:flex-row lg:items-baseline lg:gap-3">
        <span aria-hidden="true" class="text-section-title lg:text-compact-title">COOKED</span>
        <h2 id="cooked-title" class="text-title">作った料理</h2>
      </div>

      <ul
        v-if="cooked.dishes.length > 0"
        class="flex flex-col rounded-card bg-surface px-4 lg:gap-3 lg:bg-transparent lg:px-0"
      >
        <li
          v-for="dish in cooked.dishes"
          :key="dish.id"
          class="flex min-h-row items-center gap-3 border-b border-line py-2 last:border-b-0 lg:rounded-card lg:border-b-0 lg:bg-surface lg:px-4 lg:py-3"
        >
          <DishLink :dish-id="dish.id" :dish-name="dish.dishName">
            <span class="font-display">{{ jstDotDate(dish.createdAt) }}</span>・{{
              dish.servings
            }}人分・{{ dish.itemCount }}品を追加
          </DishLink>
          <AppButton
            variant="secondary"
            :href="cookAgainHref(dish)"
            label="また作る"
            :aria-label="`${dish.dishName}・${dish.servings}人分をまた作る`"
            class="shrink-0"
          />
        </li>
      </ul>

      <EmptyState
        v-else
        class="lg:flex-1"
        message="まだ作った料理はありません。"
        hint="料理・食材で材料をリストに追加すると、ここに残ります。"
      >
        <AppButton variant="secondary" :href="dishHref" label="料理・食材を開く" />
      </EmptyState>

      <LoadMore v-if="cooked.nextDish !== null" :load="loadMoreCooked" />
    </section>
  </main>
</template>
