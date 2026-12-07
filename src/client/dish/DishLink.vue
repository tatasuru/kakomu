<script setup lang="ts">
import { Link, useParams } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed } from "vue";

// 料理の名前と、その下の小さな文(slot)。dishId(dish_log の id)があれば全体がリンクになり、押すとレシピを開く
// (docs/specs/dish-recipe.md)。
const props = defineProps<{ dishId: string | null; dishName: string; large?: boolean }>();
const { groupId } = useParams<"/g/[groupId]">();
const link = computed(
  () =>
    props.dishId && {
      href: routeUrl("/g/[groupId]/dish/[dishId]", { params: { groupId, dishId: props.dishId } }),
    },
);
</script>

<template>
  <component
    :is="link ? Link : 'span'"
    v-bind="link || {}"
    class="flex min-h-touch min-w-0 flex-1 flex-col justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
  >
    <span :class="large ? 'text-heading' : 'text-item'" class="break-words">{{ dishName }}</span>
    <span class="text-caption text-ink-muted"><slot /></span>
    <span v-if="link" class="text-caption underline">レシピを見る</span>
  </component>
</template>
