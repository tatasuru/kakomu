<script setup lang="ts">
import { useObject } from "@ai-sdk/vue";
import { useParams, useRouter } from "@void/vue";
import { fetch as typedFetch } from "../../../../src/client/navCache";
import { routeUrl } from "void/routes";
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from "vue";
import { z } from "zod";
import AppButton from "../../../../src/client/components/AppButton.vue";
import AppHeader from "../../../../src/client/components/AppHeader.vue";
import EmptyState from "../../../../src/client/components/EmptyState.vue";
import DishComposer from "../../../../src/client/dish/DishComposer.vue";
import DishPicker from "../../../../src/client/dish/DishPicker.vue";
import TonightCard from "../../../../src/client/dish/TonightCard.vue";
import { bulkRequest, isPicked, pickRows } from "../../../../src/client/dish/model";
import { useDinner } from "../../../../src/client/dish/useDinner";
import { reportGroupError } from "../../../../src/client/groupErrors";
import { trackKeyboardInset } from "../../../../src/client/keyboardInset";
import { showToast } from "../../../../src/client/toast";
import {
  DISH_CACHE_HEADER,
  DISH_FAILED_MESSAGE,
  dishOutputSchema,
} from "../../../../src/shared/dish";
import type { DishRequest, Ingredient } from "../../../../src/shared/dish";
import { nameKey } from "../../../../src/shared/normalize";
import type { Props } from "./index.server";

const props = defineProps<Props>();
const params = useParams<"/g/[groupId]/dish">();
const router = useRouter();
const dinner = useDinner(params.groupId);

/** 最後に調べた料理名と人数。結果の見出しと、リストに入れるときの料理名に使う。 */
const asked = ref<DishRequest | null>(null);
/** 返事の応答の状態。断られた(429・503)か、使い回した結果か。useObject は応答を見せないので、fetch を包んで取る。 */
const response = reactive({ status: 0, cached: false });
/** 最後まで届き、形を確かめた返事。これがあるときだけリストに入れられる。 */
const result = shallowRef<Array<Ingredient> | null>(null);
const failure = ref("");

const { object, submit, isLoading } = useObject({
  api: `/api/g/${params.groupId}/dish`,
  schema: dishOutputSchema(props.stores.map((store) => store.name)),
  fetch: async (input, init) => {
    const res = await fetch(input, init);
    response.status = res.status;
    response.cached = res.headers.get(DISH_CACHE_HEADER) === "hit";
    return res;
  },
  onFinish: ({ object: output }) => {
    if (output) {
      result.value = output.ingredients;
      itemIds = output.ingredients.map(() => crypto.randomUUID());
      requestId = crypto.randomUUID();
    } else {
      failure.value = DISH_FAILED_MESSAGE;
    }
    // AI を呼んだら、残りの回数を読み直す(F-6.8)。途中で失敗しても数えていることがあるため。
    if (!response.cached) {
      void router.refresh();
    }
  },
  onError: (error) => {
    failure.value = refusalMessage(error.message) ?? DISH_FAILED_MESSAGE;
    if (response.status === 429) {
      void router.refresh();
    }
  },
});

const refusalSchema = z.object({ message: z.string() });

/** 断られたときの body(`{ message }`)の文言。 */
function refusalMessage(body: string): string | null {
  try {
    const parsed = refusalSchema.safeParse(JSON.parse(body));
    return parsed.success ? parsed.data.message : null;
  } catch {
    return null;
  }
}

// リストに入れる要求の id。返事ごとにつくり、送り直しても同じ id にする(二重に入れない)。
let requestId = "";
let itemIds: Array<string> = [];

/** 人が押して切り替えた行。押していない行ははじめの値(isPicked)。 */
const toggled = reactive(new Map<number, boolean>());

const rows = computed(() => pickRows(object.value?.ingredients ?? [], props.recentPurchases));
const picked = computed(
  () => new Set(rows.value.flatMap((row) => (isPicked(row, toggled) ? [row.index] : []))),
);

function toggle(index: number) {
  const row = rows.value.find((r) => r.index === index);
  if (row) {
    toggled.set(index, !isPicked(row, toggled));
  }
}

// スマホは「料理を入れる」(B2)と「材料を選ぶ」(B3)を切り替え、PC は左右に並べる(F-8.4)。
// 材料を選ぶ画面は履歴に #pick で積み、端末の戻るで料理を入れる画面に戻れるようにする。
type Step = "input" | "pick";
const step = ref<Step>("input");
const PICK_HASH = "#pick";

function syncStep() {
  step.value = window.location.hash === PICK_HASH && asked.value ? "pick" : "input";
}

// PC(lg 以上)か。PC は B2 と B3 を並べるので、帯は DISH のままにする。
const wide = ref(false);
let wideQuery: MediaQueryList | undefined;
const syncWide = () => {
  wide.value = wideQuery?.matches ?? false;
};

onMounted(() => {
  // 読み直したときに #pick が残っていても、結果は無いので料理を入れる画面にする。
  if (window.location.hash === PICK_HASH) {
    history.replaceState(history.state, "", window.location.pathname + window.location.search);
  }
  window.addEventListener("popstate", syncStep);
  wideQuery = window.matchMedia("(width >= 64rem)");
  syncWide();
  wideQuery.addEventListener("change", syncWide);
});
onBeforeUnmount(() => {
  window.removeEventListener("popstate", syncStep);
  wideQuery?.removeEventListener("change", syncWide);
});

// 入力中の入力欄を、キーボードの上に留める(リストと同じ)。材料を選ぶ画面に移ったら止める。
// 止めないと、キーボードが閉じたときに、材料を選ぶ画面を、入力を始めたときの位置へスクロールしてしまう。
let stopKeyboardInset: (() => void) | undefined;
function syncKeyboardInset() {
  stopKeyboardInset?.();
  stopKeyboardInset = step.value === "input" ? trackKeyboardInset() : undefined;
}
onMounted(syncKeyboardInset);
watch(step, syncKeyboardInset);
onBeforeUnmount(() => stopKeyboardInset?.());

// アプリに戻ったら読み直す。離れている間に日が変わったり、ほかのメンバーが夕飯を決めたり材料を買ったりするため。
function refreshWhenVisible() {
  if (document.visibilityState === "visible") {
    router.refresh({ viewTransition: false }).catch(() => undefined);
  }
}
onMounted(() => document.addEventListener("visibilitychange", refreshWhenVisible));
onBeforeUnmount(() => document.removeEventListener("visibilitychange", refreshWhenVisible));

/** スマホで材料を選んでいる間だけ、帯を PICK UP にする。帯は1つにして、端末の上の端の色(AppHeader)を帯とそろえる。 */
const pickHeader = computed(() => step.value === "pick" && asked.value !== null && !wide.value);

function backToInput() {
  if (window.location.hash === PICK_HASH) {
    history.back();
  } else {
    step.value = "input";
  }
}

function search(request: DishRequest) {
  asked.value = request;
  result.value = null;
  failure.value = "";
  toggled.clear();
  void submit(request);
  if (step.value !== "pick") {
    history.pushState(history.state, "", PICK_HASH);
    step.value = "pick";
    window.scrollTo({ top: 0 });
  }
}

const adding = ref(false);
const pickedCount = computed(() => picked.value.size);

async function addToList() {
  if (!asked.value || !result.value || pickedCount.value === 0) {
    return;
  }
  adding.value = true;
  const { dishName } = asked.value;
  const body = bulkRequest({
    id: requestId,
    itemIds,
    ...asked.value,
    ingredients: result.value,
    picked: picked.value,
    stores: props.stores,
  });
  try {
    const { tonight } = await typedFetch("/api/g/[groupId]/items/bulk", {
      method: "POST",
      params: { groupId: params.groupId },
      body,
    });
    const added = `「${dishName}」の材料を${body.items.length}品`;
    if (tonight) {
      // 取り消すのは夕飯だけで、材料はリストに残す。夕飯のつもりでない料理(お弁当など)だったときのため。
      showToast(`${added}追加して、今日の夕飯にしました`, {
        label: "取り消す",
        run: () => void dinner.drop({ dishName, dishKey: nameKey(dishName) }, "keep"),
      });
    } else {
      showToast(`${added}リストに追加しました`);
    }
    await router.visit(routeUrl("/g/[groupId]", { params: { groupId: params.groupId } }));
  } catch (error) {
    await reportGroupError(error, router, "リストに追加できませんでした");
  } finally {
    adding.value = false;
  }
}

const listHref = computed(() => routeUrl("/g/[groupId]", { params: { groupId: params.groupId } }));
</script>

<!-- B2・B3 / D2。スマホは今日の夕飯と料理の入力欄の画面と、材料を選ぶ画面を切り替え、PC(lg 以上)は左右に並べる。 -->
<template>
  <!-- 帯が替わるときは作り直す。縮んだときの位置と端末の上の端の色を、新しい帯で測り直すため。 -->
  <AppHeader
    v-if="pickHeader && asked"
    key="pick"
    band="orange"
    band-title="PICK UP"
    :title="`${asked.dishName}の材料・${asked.servings}人分`"
    :back="{ label: '料理を入れる画面に戻る', onClick: backToInput }"
  />
  <AppHeader v-else key="dish" band="turquoise" band-title="DISH" title="今日の夕飯と材料" />

  <main class="flex flex-1 flex-col pt-8 lg:flex-row lg:items-start lg:gap-8 lg:px-8 lg:pb-8">
    <div
      :class="{ 'max-lg:hidden': step === 'pick' }"
      class="flex flex-1 flex-col gap-4 lg:w-96 lg:flex-none lg:gap-8"
    >
      <!-- スマホはタブバーの上端に下端を合わせて貼り付ける(リストの入力欄と同じ)。PC は列の上に置く。
           PC の z-1 は、入力欄の下に重ねる欄を、今日の夕飯より上に出すため。 -->
      <div
        data-composer
        data-above-tabbar
        class="sticky bottom-[calc(var(--spacing)*3+var(--spacing-touch)+var(--spacing-safe-bottom))] z-10 order-last mt-auto rounded-t-sheet bg-surface px-4 py-3 lg:static lg:z-1 lg:order-none lg:mt-0 lg:rounded-none lg:bg-transparent lg:p-0"
      >
        <DishComposer
          :recent="recentDishes"
          :quota="quota"
          :busy="isLoading ?? false"
          :initial="prefill"
          @submit="search"
        />
      </div>
      <TonightCard
        :data-collapse-tail="!wide && step === 'input' ? 'page' : undefined"
        :tonight="tonight"
        :quota="quota"
        :searching="isLoading ?? false"
        :main-variant="wide && asked ? 'secondary' : 'primary'"
        class="px-4 lg:px-0"
        @search="search"
      />
    </div>

    <section
      aria-label="材料"
      :class="{ 'max-lg:hidden': step === 'input' }"
      class="flex min-w-0 flex-1 flex-col gap-6 max-lg:px-4 max-lg:pb-8 lg:self-stretch"
    >
      <!-- PC で調べる前は、左の列と同じ高さの枠を出す(D2)。 -->
      <EmptyState
        v-if="!asked"
        title-en="PICK UP"
        message="料理を調べると、ここに材料が並びます。"
        hint="いらないものを外して、そのままリストに追加できます。"
        class="flex-1 max-lg:hidden"
      />

      <template v-else>
        <div
          v-if="failure"
          role="alert"
          class="flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-6 text-center"
        >
          <p class="text-item">{{ failure }}</p>
          <AppButton
            v-if="response.status !== 429"
            variant="secondary"
            label="もう一度調べる"
            @click="search(asked)"
          />
        </div>

        <DishPicker
          v-if="rows.length > 0 || (isLoading && !failure)"
          :data-collapse-tail="pickHeader ? 'page' : undefined"
          :asked="asked"
          :rows="rows"
          :picked="picked"
          :loading="isLoading ?? false"
          @toggle="toggle"
        />

        <!-- タブバーの上端に下端を合わせて貼り付ける(リストの入力欄と同じ)。PC は下端に貼り付ける。 -->
        <div
          v-if="result"
          data-above-tabbar
          class="sticky bottom-[calc(var(--spacing)*3+var(--spacing-touch)+var(--spacing-safe-bottom))] z-10 flex flex-col gap-2 bg-cream py-3 lg:bottom-0"
        >
          <AppButton
            v-if="pickedCount > 0"
            variant="primary"
            :label="`${pickedCount}品をリストに追加`"
            busy-label="リストに追加しています…"
            :busy="adding"
            class="w-full"
            @click="addToList"
          />
          <AppButton v-else variant="secondary" label="追加せずにリストへ戻る" :href="listHref" />
        </div>
      </template>
    </section>
  </main>
</template>
