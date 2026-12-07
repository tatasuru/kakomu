<script setup lang="ts">
// 入力欄にフォーカスがある間だけ出す欄(リストの候補、料理・食材の最近つくった料理)。
// 位置を absolute にして、出し入れで入力欄も下の内容も動かさない。タップした瞬間に入力欄が動くと、
// iOS がキーボードを出さないことがある(app.css)。置く側の入れ物を relative にする。
defineProps<{ open: boolean }>();
</script>

<template>
  <!-- スマホ: 入力バーの後ろから上へ出す。下の端を入力バーの角丸の分だけ入力バーに潜らせ、角の隙間を埋める。
       PC: 入力欄の下に重ねる。 -->
  <div
    :class="
      open
        ? 'visible translate-y-0 opacity-100'
        : 'invisible translate-y-4 opacity-0 lg:-translate-y-1.5'
    "
    class="absolute -inset-x-4 bottom-[calc(100%+var(--spacing)*3-var(--radius-sheet))] -z-10 flex flex-col rounded-t-sheet bg-surface pb-(--radius-sheet) transition-[translate,opacity,visibility] duration-200 will-change-opacity lg:inset-x-0 lg:top-full lg:bottom-auto lg:z-20 lg:mt-2 lg:rounded-card lg:border-control lg:border-ink lg:p-2"
  >
    <slot />
  </div>
</template>
