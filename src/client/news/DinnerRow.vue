<script setup lang="ts">
import { Link } from "@void/vue";
import type { Href } from "void/routes";
import type { NewsDinner } from "../../shared/news";
import AppIcon from "../components/AppIcon.vue";
import DangoAvatar from "../components/DangoAvatar.vue";
import { dinnerStatus, personLabel } from "./model";

// 「家族に聞く」の1行。今日の分だけ href を渡し、押すと料理・食材へ移る。
defineProps<{ dinner: NewsDinner; href?: Href }>();
</script>

<template>
  <li class="border-b border-line last:border-b-0">
    <component
      :is="href ? Link : 'div'"
      v-bind="href ? { href } : {}"
      class="flex min-h-row items-center gap-3 py-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
    >
      <DangoAvatar v-if="dinner.from.avatar" :avatar="dinner.from.avatar" />
      <span class="flex min-w-0 flex-1 flex-col">
        <span class="text-item break-words">{{ dinnerStatus(dinner) }}</span>
        <span v-for="(vote, index) in dinner.votes" :key="index" class="text-body break-words">
          {{ personLabel(vote.person) }}は{{ vote.dishName }}が食べたい
        </span>
        <span class="text-caption break-words text-ink-muted">
          {{ personLabel(dinner.from) }}が聞きました・{{ dinner.dishNames.join("・") }}
        </span>
      </span>
      <AppIcon v-if="href" name="arrow-right" :size="16" />
    </component>
  </li>
</template>
