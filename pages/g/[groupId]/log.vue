<script setup lang="ts">
import { useParams, useRouter } from "@void/vue";
import { FetchError, fetch } from "void/client";
import { routeUrl } from "void/routes";
import { onBeforeUnmount, reactive, ref, shallowRef, watch } from "vue";
import AppButton from "../../../src/client/components/AppButton.vue";
import AppHeader from "../../../src/client/components/AppHeader.vue";
import AppIcon from "../../../src/client/components/AppIcon.vue";
import { reportGroupError } from "../../../src/client/groupErrors";
import { itemsApi } from "../../../src/client/list/api";
import { formatQuantity } from "../../../src/client/list/model";
import { createListState } from "../../../src/client/list/state";
import { showToast } from "../../../src/client/toast";
import { LEFT_MEMBER_NAME } from "../../../src/shared/log";
import type { LogDay, LogItem } from "../../../src/shared/log";
import { jstDotDate, jstTime, jstWeekdayEn } from "../../../src/shared/time";
import type { Props } from "./log.server";

const props = defineProps<Props>();
const params = useParams<"/g/[groupId]">();
const router = useRouter();
const listHref = routeUrl("/g/[groupId]", { params: { groupId: params.groupId } });

// 「もっと見る」で足した日も持つ。断られて画面を読み直したら(reportGroupError)、最初の14日分に戻す。
const days = shallowRef<ReadonlyArray<LogDay>>(props.days);
const nextBefore = ref(props.nextBefore);
watch(
  () => props.days,
  () => {
    days.value = props.days;
    nextBefore.value = props.nextBefore;
  },
);

const loading = ref(false);
const loadFailed = ref(false);

async function loadMore() {
  if (nextBefore.value === null) {
    return;
  }
  loading.value = true;
  loadFailed.value = false;
  try {
    const log = await fetch("/api/g/[groupId]/log", {
      params: { groupId: params.groupId },
      query: { before: String(nextBefore.value) },
    });
    days.value = [...days.value, ...log.days];
    nextBefore.value = log.nextBefore;
  } catch (error) {
    loadFailed.value = true;
    // もうメンバーでなければ `/` へ送る。ほかの失敗は、ボタンの上に出して押し直せるようにする。
    if (error instanceof FetchError && error.status === 404) {
      await reportGroupError(error, router, "");
    }
  } finally {
    loading.value = false;
  }
}

// もう一度リストへ(F-7.2)は、リストの画面と同じ追加の道(楽観的更新・取り消し・失敗の知らせ)を通す。
// この画面はリストを出さないので、品目と覚えた品目は空で持つ。まとめたか(F-4.4)は返事の行で決まる。
const list = createListState(
  [],
  () => ({ memory: [], stores: [] }),
  itemsApi(params.groupId),
  (error) => void reportGroupError(error, router, "リストに追加できませんでした"),
);

/** ＋をチェックにしている行。2秒で＋に戻す(F-7.2)。 */
const ADDED_MS = 2000;
const added = reactive(new Map<string, ReturnType<typeof setTimeout>>());
onBeforeUnmount(() => added.forEach(clearTimeout));

function unmark(itemId: string) {
  clearTimeout(added.get(itemId));
  added.delete(itemId);
}

function addAgain(item: LogItem) {
  if (added.has(item.id)) {
    return;
  }
  added.set(
    item.id,
    setTimeout(() => added.delete(item.id), ADDED_MS),
  );
  const { undo, done } = list.add({
    id: crypto.randomUUID(),
    name: item.name,
    quantity: item.quantity,
    unit: item.unit,
  });
  // 失敗したら(onError がトーストを出す)、チェックをすぐ＋に戻す。
  void done.then((saved) => {
    if (!saved) {
      unmark(item.id);
    }
  });
  showToast(`「${item.name}」をリストに追加しました`, { label: "取り消す", run: undo });
}

const buyer = (item: LogItem) => item.purchasedBy ?? LEFT_MEMBER_NAME;
</script>

<!-- B4 / D3。作った料理(F-7.3)は料理から(P3-2)の dish_log ができてから足す。 -->
<template>
  <AppHeader band="sky" band-title="LOG" title="履歴" />

  <main class="flex flex-1 flex-col gap-6 px-4 pt-8 pb-8 lg:max-w-3xl lg:px-8">
    <section aria-labelledby="bought-title" class="flex flex-col gap-6">
      <div class="flex flex-col items-center lg:flex-row lg:items-baseline lg:gap-3">
        <span aria-hidden="true" class="text-section-title lg:text-compact-title">BOUGHT</span>
        <h2 id="bought-title" class="text-title">買ったもの</h2>
      </div>

      <section
        v-for="day in days"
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
            <!-- 押したらチェックにして、2秒で＋に戻す。その間に押しても足さない。 -->
            <button
              type="button"
              :aria-label="
                added.has(item.id)
                  ? `${item.name}をリストに追加しました`
                  : `${item.name}をもう一度リストに追加`
              "
              :aria-disabled="added.has(item.id) || undefined"
              :class="
                added.has(item.id)
                  ? 'cursor-default border-turquoise bg-turquoise'
                  : 'border-ink bg-surface'
              "
              class="inline-flex size-touch shrink-0 items-center justify-center rounded-full border-control text-ink transition-colors duration-250 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              @click="addAgain(item)"
            >
              <AppIcon :name="added.has(item.id) ? 'check' : 'plus'" :size="20" />
            </button>
          </li>
        </ul>
      </section>

      <div v-if="days.length === 0" class="flex flex-col items-center gap-3 py-8 text-center">
        <p class="text-item">まだ買ったものはありません。</p>
        <p class="text-body text-ink-muted">購入済みにした品目が、日付ごとに残ります。</p>
        <AppButton variant="secondary" :href="listHref" label="リストを開く" />
      </div>

      <div v-if="nextBefore !== null" class="flex flex-col items-center gap-3">
        <p v-if="loadFailed" role="alert" class="text-body text-error">読み込めませんでした。</p>
        <AppButton
          variant="secondary"
          :label="loadFailed ? 'もう一度読み込む' : 'もっと見る'"
          :busy="loading"
          busy-label="読み込んでいます…"
          @click="loadMore"
        />
      </div>
    </section>
  </main>
</template>
