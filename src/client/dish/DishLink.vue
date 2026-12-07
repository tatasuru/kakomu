<script setup lang="ts">
import { Link, useParams } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed } from "vue";
import type { RecentDish } from "../../shared/dish";
import { jstDotDate } from "../../shared/time";

// つくった料理の行の左側。押すとレシピを開く(docs/specs/dish-recipe.md)。slot には人数の後に続ける文を入れる。
const props = defineProps<{ dish: RecentDish }>();
const { groupId } = useParams<"/g/[groupId]">();
const href = computed(() =>
  routeUrl("/g/[groupId]/dish/[dishId]", { params: { groupId, dishId: props.dish.id } }),
);
</script>

<template>
  <Link
    :href="href"
    class="flex min-h-touch min-w-0 flex-1 flex-col justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
  >
    <span class="text-item break-words">{{ dish.dishName }}</span>
    <span class="text-caption text-ink-muted">
      <span class="font-display">{{ jstDotDate(dish.createdAt) }}</span>・{{
        dish.servings
      }}人分<slot />
    </span>
    <span class="text-caption underline">レシピを見る</span>
  </Link>
</template>
