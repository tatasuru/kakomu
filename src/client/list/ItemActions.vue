<script setup lang="ts">
import type { Item } from "../../shared/items";
import AppIcon from "../components/AppIcon.vue";
import { formatQuantity, shownStoreName } from "./model";
import type { ItemEditorSection, ListStore } from "./model";

// 品目の「…」のメニュー(F-4.5)。PC はメニュー、スマホはシートの最初の画面に出す。
// 項目を押すと、その部分だけをシート(PC では中央のダイアログ)に出す。消すのは取り消しのトーストがあるので、その場で消す。
defineProps<{ item: Item; stores: ReadonlyArray<ListStore> }>();
const emit = defineEmits<{ edit: [section: ItemEditorSection]; remove: [] }>();

const rowClass =
  "flex min-h-touch w-full items-center gap-3 rounded-pill px-4 text-left text-title hover:bg-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
</script>

<template>
  <div class="flex flex-col">
    <button type="button" :class="rowClass" @click="emit('edit', 'quantity')">
      <span class="flex-1">数量・単位を変える</span>
      <span class="text-caption text-ink-muted">{{
        formatQuantity(item.quantity, item.unit)
      }}</span>
      <AppIcon name="arrow-right" :size="16" />
    </button>
    <button type="button" :class="rowClass" @click="emit('edit', 'move')">
      <span class="flex-1">売り場を移す</span>
      <span class="text-caption text-ink-muted">{{ shownStoreName(item, stores) }}</span>
      <AppIcon name="arrow-right" :size="16" />
    </button>
    <!-- 消すのは編集とは別の操作なので、行ではなくボタンにする。形と高さはデザインシステムの Button の
         「戻せない操作」に合わせ、下に並ぶ「キャンセル」と同じ幅のピルにする。 -->
    <div class="mt-2 flex border-t border-line pt-3">
      <button
        type="button"
        class="inline-flex min-h-input w-full items-center justify-center gap-2 rounded-pill border-control border-error px-6 text-title text-error hover:bg-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error"
        @click="emit('remove')"
      >
        <AppIcon name="trash" :size="20" />
        リストから消す
      </button>
    </div>
  </div>
</template>
