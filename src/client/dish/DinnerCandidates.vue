<script setup lang="ts">
import { useParams, useShared } from "@void/vue";
import { computed, ref, watch } from "vue";
import type { DinnerCandidate } from "../../shared/dinner";
import { SHOWN_CANDIDATES } from "../../shared/dinnerAsk";
import type { DinnerAsk } from "../../shared/dinnerAsk";
import AppButton from "../components/AppButton.vue";
import AvatarStack from "../components/AvatarStack.vue";
import DishLink from "./DishLink.vue";
import { useDinner } from "./useDinner";

// 今日の夕飯の候補(docs/specs/dinner.md)。3つずつ出す。家族に聞いた日は、聞いた料理が先頭に並ぶ。
// ほかの人に聞かれてまだ答えていない人には「食べたい」、それ以外の人には「これにする」を出す。
const props = defineProps<{ candidates: Array<DinnerCandidate>; ask: DinnerAsk | null }>();
/** 操作が終わり、押したボタンが無くなったかもしれない。 */
const emit = defineEmits<{ done: [] }>();

const { groupId } = useParams<"/g/[groupId]">();
const dinner = useDinner(groupId);
const shared = useShared();

const offset = ref(0);
// 聞いた料理は先頭に並ぶ。「ほかの候補」を見ている間に聞かれても、その料理を出す。
watch(
  () => props.ask === null,
  () => {
    offset.value = 0;
  },
);
/** いま出す候補。最後まで出したら最初に戻る。 */
const shown = computed(() => {
  const { candidates } = props;
  return Array.from(
    { length: Math.min(SHOWN_CANDIDATES, candidates.length) },
    (_, i) => candidates[(offset.value + i) % candidates.length],
  );
});

/** 1人のグループには、聞く相手がいない。 */
const canAsk = computed(
  () =>
    props.ask === null &&
    (shared.myGroups?.find((group) => group.id === groupId)?.avatars.length ?? 0) > 1,
);

const votesFor = (dishKey: string) =>
  props.ask?.votes.filter((vote) => vote.dishKey === dishKey) ?? [];
const voted = computed(() => props.ask?.votes.some((vote) => vote.mine) ?? false);
const rechoosing = ref(false);
const voting = computed(
  () => props.ask !== null && !props.ask.mine && (!voted.value || rechoosing.value),
);
const canVote = (dishKey: string) =>
  voting.value && props.ask?.dishes.some((dish) => dish.dishKey === dishKey);

/** 送っている途中の操作。料理のボタンなら dishKey、「家族に聞く」なら "ask"。 */
const pending = ref<string | null>(null);

async function run(key: string, action: () => Promise<void>) {
  if (pending.value !== null) {
    return;
  }
  pending.value = key;
  await action();
  pending.value = null;
  emit("done");
}

const decide = (dish: DinnerCandidate) => run(dish.dishKey, () => dinner.decide(dish));
const vote = (dish: DinnerCandidate) =>
  run(dish.dishKey, async () => {
    await dinner.vote(dish.dishKey);
    rechoosing.value = false;
  });
const askFamily = () => run("ask", () => dinner.ask(shown.value));

const linkButton =
  "min-h-touch px-4 text-body underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
</script>

<template>
  <ul aria-live="polite" class="rounded-card bg-surface px-4">
    <li
      v-for="dish in shown"
      :key="dish.dishKey"
      class="flex min-h-row items-center gap-3 border-b border-line py-2 last:border-b-0"
    >
      <DishLink :dish-id="dish.dishLogId" :dish-name="dish.dishName">{{ dish.caption }}</DishLink>
      <template v-if="votesFor(dish.dishKey).length > 0">
        <AvatarStack :avatars="votesFor(dish.dishKey).map((vote) => vote.avatar)" :size="32" />
        <span class="sr-only">
          {{
            votesFor(dish.dishKey)
              .map((vote) => `${vote.name}さん`)
              .join("、")
          }}が食べたい
        </span>
      </template>
      <AppButton
        v-if="canVote(dish.dishKey)"
        variant="secondary"
        label="食べたい"
        busy-label="伝えています…"
        :busy="pending === dish.dishKey"
        :disabled="pending !== null && pending !== dish.dishKey"
        :aria-label="`${dish.dishName}が食べたい`"
        class="shrink-0"
        @click="vote(dish)"
      />
      <AppButton
        v-else
        variant="secondary"
        label="これにする"
        busy-label="決めています…"
        :busy="pending === dish.dishKey"
        :disabled="pending !== null && pending !== dish.dishKey"
        :aria-label="`${dish.dishName}、これにする`"
        class="shrink-0"
        @click="decide(dish)"
      />
    </li>
  </ul>
  <div class="flex items-center justify-center gap-3">
    <AppButton
      v-if="canAsk"
      variant="secondary"
      label="家族に聞く"
      busy-label="聞いています…"
      :busy="pending === 'ask'"
      :disabled="pending !== null && pending !== 'ask'"
      @click="askFamily"
    />
    <button
      v-if="voted && !rechoosing"
      type="button"
      :class="linkButton"
      @click="
        rechoosing = true;
        offset = 0;
      "
    >
      選び直す
    </button>
    <button
      v-if="candidates.length > SHOWN_CANDIDATES"
      type="button"
      :class="linkButton"
      @click="offset += SHOWN_CANDIDATES"
    >
      ほかの候補
    </button>
  </div>
</template>
