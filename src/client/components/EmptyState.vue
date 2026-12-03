<script setup lang="ts">
// 何もないときの表示。点線の枠の中に、何が無いかと、どうすれば出てくるかを書く(料理・食材の PICK UP と同じ形)。
// 次にすることのボタンは中身(slot)に入れる。
defineProps<{
  /** 枠の上に薄く出す英字。すぐ上に同じ見出しがあるときは付けない。 */
  titleEn?: string;
  message: string;
  hint?: string;
}>();
</script>

<template>
  <div
    class="flex flex-col items-center justify-center gap-3 rounded-card border-control border-dashed border-ink-muted px-6 py-8 text-center"
  >
    <span v-if="titleEn" aria-hidden="true" class="text-section-title text-ink-muted">
      {{ titleEn }}
    </span>
    <p class="text-item">{{ message }}</p>
    <p v-if="hint" class="text-body text-ink-muted">{{ hint }}</p>
    <slot />
  </div>
</template>
