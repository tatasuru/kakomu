<script setup lang="ts">
import { computed } from "vue";
import type { DishRequest } from "../../shared/dish";
import AppIcon from "../components/AppIcon.vue";
import type { PickRow } from "./model";

// 材料を選ぶ(B3・D2 の右)。材料と調味料に分け(F-6.2)、行を押すと入れる・入れないを切り替える。
// 行は届いた順に増える。最近買ったもの・なくても作れるものには文を添える(F-6.3・F-6.4)。買う数を出す(F-6.5)。
const props = defineProps<{
  asked: DishRequest;
  rows: Array<PickRow>;
  picked: ReadonlySet<number>;
  loading: boolean;
}>();
const emit = defineEmits<{ toggle: [index: number] }>();

const SECTIONS = [
  { kind: "ingredient", en: "MAIN", title: "材料" },
  { kind: "seasoning", en: "SEASONING", title: "調味料" },
] as const;

const sections = computed(() =>
  SECTIONS.map((section) => {
    const rows = props.rows.filter((row) => row.kind === section.kind);
    return { ...section, rows, kept: rows.filter((row) => props.picked.has(row.index)).length };
  }),
);

/** 届いた材料がある区分だけを出す。調べ終わったら、0品の区分も「ありません」と出す。 */
const shownSections = computed(() =>
  sections.value.filter((section) => section.rows.length > 0 || !props.loading),
);

/** 「材料6品・調味料3品」(screen-rules §10 の、事実で書く)。 */
const summary = computed(() =>
  sections.value.map((section) => `${section.title}${section.rows.length}品`).join("・"),
);
</script>

<template>
  <!-- 右の列が広い PC では、材料と調味料を左右に並べる(D2)。画面の幅ではなく、この部品の幅で決める。 -->
  <div class="@container flex flex-col gap-6">
    <div class="flex flex-col gap-1 rounded-card bg-navy px-6 py-6 text-ink-inverse" role="status">
      <span class="flex items-center gap-3">
        <span class="text-label-en">{{ loading ? "SEARCHING" : "FOUND!" }}</span>
        <!-- 調べている間は、だんごの3つの玉が順に跳ねる。 -->
        <span v-if="loading" aria-hidden="true" class="flex items-end gap-1.5">
          <span class="dango-bounce size-2.5 rounded-full bg-pink" />
          <span class="dango-bounce size-2.5 rounded-full bg-ink-inverse [animation-delay:150ms]" />
          <span class="dango-bounce size-2.5 rounded-full bg-[#8fbf5a] [animation-delay:300ms]" />
        </span>
      </span>
      <p class="text-heading break-words">{{ asked.dishName }}・{{ asked.servings }}人分</p>
      <p class="text-body">
        {{ loading ? `材料を調べています…(${rows.length}品)` : summary }}
      </p>
    </div>

    <!-- 区分と材料の行は、届いたときにふわっと出す。 -->
    <TransitionGroup
      tag="div"
      class="grid items-start gap-6 @lg:grid-cols-2"
      enter-active-class="transition-[opacity,translate] duration-400 ease-out motion-reduce:transition-none"
      enter-from-class="translate-y-3 opacity-0"
    >
      <section
        v-for="section in shownSections"
        :key="section.kind"
        :aria-labelledby="`pick-${section.kind}`"
        class="flex flex-col gap-3"
      >
        <!-- 左右に並べて列が狭いときは、見出しを途中で折らず、英字の下に送る。 -->
        <div
          class="flex flex-col items-center lg:flex-row lg:flex-wrap lg:items-baseline lg:gap-x-3"
        >
          <span aria-hidden="true" class="text-section-title lg:text-compact-title">
            {{ section.en }}
          </span>
          <h2 :id="`pick-${section.kind}`" class="text-title">
            {{ section.title }}・{{ section.kept }}/{{ section.rows.length }}品を追加
          </h2>
        </div>
        <TransitionGroup
          v-if="section.rows.length > 0"
          tag="ul"
          class="rounded-card bg-surface px-4"
          enter-active-class="transition-[opacity,translate] duration-400 ease-out motion-reduce:transition-none"
          enter-from-class="translate-y-2 opacity-0"
        >
          <li
            v-for="row in section.rows"
            :key="row.index"
            class="border-b border-line last:border-b-0"
          >
            <button
              type="button"
              :aria-pressed="picked.has(row.index)"
              :aria-label="`${row.name}${row.buy ? ` ${row.buy}` : ''}(${picked.has(row.index) ? 'リストに入れる' : '入れない'})`"
              class="flex min-h-row w-full items-center gap-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              @click="emit('toggle', row.index)"
            >
              <span
                :class="picked.has(row.index) ? 'bg-orange' : 'bg-surface'"
                class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border-control border-ink text-ink"
              >
                <AppIcon v-if="picked.has(row.index)" name="check" :size="16" />
              </span>
              <span class="flex min-w-0 flex-1 flex-col items-start gap-1">
                <span
                  :class="picked.has(row.index) ? 'text-ink' : 'text-ink-muted line-through'"
                  class="text-item break-words"
                >
                  {{ row.name }}
                </span>
                <span
                  v-for="note in row.notes"
                  :key="note"
                  class="rounded-pill bg-cream px-2 text-caption"
                >
                  {{ note }}
                </span>
              </span>
              <span class="flex shrink-0 flex-col items-end">
                <span class="text-body">{{ row.buy }}</span>
                <span v-if="row.amount" class="text-caption text-ink-muted">
                  料理に{{ row.amount }}
                </span>
              </span>
            </button>
          </li>
        </TransitionGroup>
        <p v-else-if="!loading" class="text-center text-body text-ink-muted">
          {{ section.title }}はありません。
        </p>
      </section>
    </TransitionGroup>
  </div>
</template>

<style scoped>
@keyframes dango-bounce {
  0%,
  60%,
  100% {
    translate: 0 0;
  }
  30% {
    translate: 0 -6px;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .dango-bounce {
    animation: dango-bounce 1s ease-in-out infinite;
  }
}
</style>
