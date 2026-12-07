<script setup lang="ts">
import { useParams, useRouter } from "@void/vue";
import { routeUrl } from "void/routes";
import { onMounted, ref, shallowRef } from "vue";
import AppButton from "../../../../src/client/components/AppButton.vue";
import AppHeader from "../../../../src/client/components/AppHeader.vue";
import EmptyState from "../../../../src/client/components/EmptyState.vue";
import DishStatusCard from "../../../../src/client/dish/DishStatusCard.vue";
import { reportGroupError } from "../../../../src/client/groupErrors";
import { fetch as typedFetch } from "../../../../src/client/navCache";
import type { Props } from "./[dishId].server";

// つくった料理のレシピ(docs/specs/dish-recipe.md)。まだ無ければ、開いた後に AI で作る。
const props = defineProps<Props>();
const { groupId, dishId } = useParams<"/g/[groupId]/dish/[dishId]">();
const router = useRouter();
const dishHref = routeUrl("/g/[groupId]/dish", { params: { groupId } });

const recipe = shallowRef(props.dish?.recipe ?? null);
// 無いレシピは開いた後に作り始めるので、はじめから作っている表示にする。
const making = ref(recipe.value === null);

async function make(regenerate: boolean) {
  making.value = true;
  try {
    const made = await typedFetch("/api/g/[groupId]/dishes/[dishId]/recipe", {
      method: "POST",
      params: { groupId, dishId },
      body: { regenerate },
    });
    recipe.value = made.recipe;
  } catch (error) {
    await reportGroupError(error, router, "レシピを作れませんでした");
  } finally {
    making.value = false;
  }
}

onMounted(() => {
  if (props.dish && !recipe.value) {
    void make(false);
  }
});
</script>

<template>
  <AppHeader
    band="orange"
    band-title="RECIPE"
    :title="dish ? `${dish.dishName}・${dish.servings}人分` : 'レシピ'"
    :back="{ href: dishHref, label: '料理・食材に戻る' }"
  />

  <main class="flex flex-1 flex-col gap-8 px-4 pt-8 pb-8 lg:max-w-3xl lg:px-8">
    <EmptyState v-if="!dish" message="この料理は見つかりません。">
      <AppButton variant="secondary" :href="dishHref" label="料理・食材に戻る" />
    </EmptyState>

    <template v-else-if="recipe">
      <section aria-labelledby="ingredients" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <span aria-hidden="true" class="text-section-title">INGREDIENTS</span>
          <h2 id="ingredients" class="text-title">材料・{{ dish.servings }}人分</h2>
        </div>
        <ul class="rounded-card bg-surface px-4">
          <li
            v-for="(ingredient, index) in recipe.ingredients"
            :key="index"
            class="flex min-h-touch items-center justify-between gap-4 border-b border-line py-2 last:border-b-0"
          >
            <span class="min-w-0 text-item break-words">{{ ingredient.name }}</span>
            <span class="max-w-1/2 shrink-0 text-right text-body">{{ ingredient.amount }}</span>
          </li>
        </ul>
      </section>

      <section aria-labelledby="steps" class="flex flex-col gap-3">
        <div class="flex flex-col items-center">
          <span aria-hidden="true" class="text-section-title">HOW TO</span>
          <h2 id="steps" class="text-title">作り方</h2>
        </div>
        <ol class="rounded-card bg-surface px-4">
          <li
            v-for="(step, index) in recipe.steps"
            :key="index"
            class="flex gap-4 border-b border-line py-4 last:border-b-0"
          >
            <span aria-hidden="true" class="w-8 shrink-0 text-numeral">{{ index + 1 }}</span>
            <span class="min-w-0 text-item break-words">{{ step }}</span>
          </li>
        </ol>
        <p class="text-body">
          AIが作ったレシピです。肉や魚は、中まで火が通ったか確かめてください。
        </p>
      </section>

      <AppButton
        variant="secondary"
        label="レシピを作り直す"
        busy-label="作り直しています…"
        :busy="making"
        @click="make(true)"
      />
    </template>

    <DishStatusCard v-else-if="making" :dish="dish" label-en="COOKING" loading>
      レシピを作っています…
    </DishStatusCard>

    <div
      v-else
      role="alert"
      class="flex flex-col items-center gap-3 rounded-card bg-surface px-6 py-6 text-center"
    >
      <p class="text-item">レシピを作れませんでした。</p>
      <AppButton variant="secondary" label="もう一度作る" @click="make(false)" />
    </div>
  </main>
</template>
