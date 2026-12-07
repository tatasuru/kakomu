<script setup lang="ts">
import { Link, useParams } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed, nextTick, ref, useTemplateRef } from "vue";
import type { DecidedTonight, DropDinnerRequest, OtherDish, Tonight } from "../../shared/dinner";
import { askHeading } from "../../shared/dinnerAsk";
import type { DinnerAsk } from "../../shared/dinnerAsk";
import { dishLimitMessage } from "../../shared/dish";
import type { DishQuota, DishRequest } from "../../shared/dish";
import AppBottomSheet from "../components/AppBottomSheet.vue";
import AppButton from "../components/AppButton.vue";
import AppIcon from "../components/AppIcon.vue";
import DinnerCandidates from "./DinnerCandidates.vue";
import DishLink from "./DishLink.vue";
import { useDinner } from "./useDinner";

// 今日の夕飯(docs/specs/dinner.md)。決まるまでは候補を3つずつ、決まったら次にすることを1つ出す。
const props = defineProps<{
  tonight: Tonight & { others: Array<OtherDish> };
  ask: DinnerAsk | null;
  quota: DishQuota;
  /** 材料を調べている間 true。 */
  searching: boolean;
  /** 次にすることのボタンの形。PC で右の列に「リストに追加」が並ぶ間は secondary にする(主ボタンは1つ)。 */
  mainVariant: "primary" | "secondary";
}>();
const emit = defineEmits<{ search: [request: DishRequest] }>();

const { groupId } = useParams<"/g/[groupId]">();
const dinner = useDinner(groupId);
const listHref = routeUrl("/g/[groupId]", { params: { groupId } });
const cookedHref = routeUrl("/g/[groupId]/log", { params: { groupId }, query: { tab: "cooked" } });
const recipeHref = (dishId: string) =>
  routeUrl("/g/[groupId]/dish/[dishId]", { params: { groupId, dishId } });

const exhausted = computed(() => props.quota.remaining <= 0);

const heading = useTemplateRef<HTMLElement>("heading");

/** 決める・やめると、押したボタンが無くなる。フォーカスの行き場が無ければ、見出しに移す。 */
async function keepFocus() {
  await nextTick();
  if (document.activeElement === document.body) {
    heading.value?.focus({ preventScroll: true });
  }
}

/** 夕飯に決めている途中の、ほかに追加した料理の id。 */
const decidingId = ref<string | null>(null);

async function decideOther(dish: OtherDish) {
  if (decidingId.value !== null) {
    return;
  }
  decidingId.value = dish.id;
  await dinner.decide(dish);
  decidingId.value = null;
  await keepFocus();
}

const sheetOpen = ref(false);
/** シートに出す内容。閉じる動きの間に夕飯が変わっても、文が変わらないように写しておく。 */
const change = ref({ dishName: "", dishKey: "", removable: 0 });
const dropping = ref<DropDinnerRequest["items"] | null>(null);

/** やっぱり変える。リストから消せる材料があれば、消すか残すかを聞く。 */
function startChange(tonight: DecidedTonight) {
  const removable = tonight.state === "shopping" ? tonight.removable : 0;
  change.value = { dishName: tonight.dishName, dishKey: tonight.dishKey, removable };
  if (removable > 0) {
    sheetOpen.value = true;
  } else {
    void drop("keep");
  }
}

/** シートを閉じた後のフォーカス。やめたら「やっぱり変える」は無くなるので、見出しに移す。 */
const afterSheet = () => document.getElementById("change-dinner") ?? heading.value;

async function drop(items: DropDinnerRequest["items"]) {
  if (dropping.value !== null) {
    return;
  }
  dropping.value = items;
  await dinner.drop(change.value, items);
  dropping.value = null;
  sheetOpen.value = false;
  await keepFocus();
}
</script>

<template>
  <section aria-labelledby="tonight-title" class="flex flex-col gap-3">
    <div class="flex flex-col items-center">
      <span aria-hidden="true" class="text-section-title">TONIGHT</span>
      <h2
        id="tonight-title"
        ref="heading"
        tabindex="-1"
        class="text-center text-title outline-none"
      >
        {{ tonight.state === "undecided" ? askHeading(ask) : "今日の夕飯" }}
      </h2>
    </div>

    <DinnerCandidates
      v-if="tonight.state === 'undecided'"
      :candidates="tonight.candidates"
      :ask="ask"
      @done="keepFocus"
    />

    <div v-else class="flex flex-col gap-3 rounded-card bg-surface p-4">
      <!-- 材料がそろったら「レシピを見る」が次にすることになるので、名前の下には出さない。 -->
      <DishLink
        :dish-id="tonight.state === 'ready' ? null : tonight.dishLogId"
        :dish-name="tonight.dishName"
        large
      >
        {{ tonight.servings }}人分<template v-if="tonight.state === 'shopping'"
          >・材料はあと{{ tonight.remaining }}品</template
        ><template v-else-if="tonight.state === 'ready'">・材料は買えました</template>
      </DishLink>
      <template v-if="tonight.state === 'decided'">
        <AppButton
          :variant="mainVariant"
          label="材料を調べる"
          busy-label="材料を調べています…"
          :busy="searching"
          :disabled="exhausted"
          class="w-full"
          @click="emit('search', { dishName: tonight.dishName, servings: tonight.servings })"
        />
        <p v-if="exhausted" class="text-body text-error">{{ dishLimitMessage(quota.limit) }}</p>
      </template>
      <AppButton
        v-else-if="tonight.state === 'shopping'"
        :variant="mainVariant"
        label="リストを見る"
        :href="listHref"
        class="w-full"
      />
      <AppButton
        v-else-if="tonight.dishLogId"
        :variant="mainVariant"
        label="レシピを見る"
        :href="recipeHref(tonight.dishLogId)"
        class="w-full"
      />
      <AppButton
        id="change-dinner"
        variant="secondary"
        label="やっぱり変える"
        busy-label="やめています…"
        :busy="dropping !== null && !sheetOpen"
        class="w-full"
        @click="startChange(tonight)"
      />
    </div>

    <!-- 入力欄から調べて材料を追加した、夕飯のほかの料理。あるときだけ出す。 -->
    <div v-if="tonight.others.length > 0" class="flex flex-col gap-2">
      <h3 id="other-dishes" class="text-center text-title">ほかに追加した料理</h3>
      <ul aria-labelledby="other-dishes" class="rounded-card bg-surface px-4">
        <li
          v-for="dish in tonight.others"
          :key="dish.id"
          class="flex min-h-row items-center gap-3 border-b border-line py-2 last:border-b-0"
        >
          <DishLink :dish-id="dish.id" :dish-name="dish.dishName">{{ dish.servings }}人分</DishLink>
          <AppButton
            v-if="tonight.state === 'undecided'"
            variant="secondary"
            label="これにする"
            busy-label="決めています…"
            :busy="decidingId === dish.id"
            :disabled="decidingId !== null && decidingId !== dish.id"
            :aria-label="`${dish.dishName}、これにする`"
            class="shrink-0"
            @click="decideOther(dish)"
          />
        </li>
      </ul>
    </div>

    <Link
      :href="cookedHref"
      class="flex min-h-touch items-center gap-2 self-center px-4 text-title underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      つくった料理とレシピ
      <AppIcon name="arrow-right" :size="16" />
    </Link>

    <AppBottomSheet
      v-model:open="sheetOpen"
      title-en="CHANGE"
      :title="`${change.dishName}をやめますか？`"
      :return-focus="afterSheet"
    >
      <p class="text-body">
        {{ change.dishName }}の材料が{{
          change.removable
        }}品、リストに残っています。消すと、今回の分は「作った料理」からも消えます。
      </p>
      <AppButton
        variant="primary"
        label="材料をリストから消す"
        busy-label="材料を消しています…"
        :busy="dropping === 'remove'"
        class="w-full"
        @click="drop('remove')"
      />
      <AppButton
        variant="secondary"
        label="材料は残す"
        busy-label="やめています…"
        :busy="dropping === 'keep'"
        class="w-full"
        @click="drop('keep')"
      />
      <!-- 消した材料は戻せないので、押し間違えないよう、やめないほうにフォーカスを置いて開く(screen-rules §9)。 -->
      <button
        type="button"
        autofocus
        class="min-h-touch self-center px-4 text-body underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        @click="sheetOpen = false"
      >
        {{ change.dishName }}のままにする
      </button>
    </AppBottomSheet>
  </section>
</template>
