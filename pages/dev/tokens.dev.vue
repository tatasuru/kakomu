<script setup lang="ts">
import { onMounted, ref, useTemplateRef } from "vue";

const colors = [
  { name: "cream", swatch: "bg-cream" },
  { name: "surface", swatch: "bg-surface" },
  { name: "ink", swatch: "bg-ink" },
  { name: "ink-muted", swatch: "bg-ink-muted" },
  { name: "ink-inverse", swatch: "bg-ink-inverse" },
  { name: "ink-on-dark-muted", swatch: "bg-ink-on-dark-muted" },
  { name: "ink-raised", swatch: "bg-ink-raised" },
  { name: "line", swatch: "bg-line" },
  { name: "border-control", swatch: "bg-border-control" },
  { name: "disabled", swatch: "bg-disabled" },
  { name: "pink", swatch: "bg-pink" },
  { name: "turquoise", swatch: "bg-turquoise" },
  { name: "orange", swatch: "bg-orange" },
  { name: "sky", swatch: "bg-sky" },
  { name: "navy", swatch: "bg-navy" },
  { name: "error", swatch: "bg-error" },
  { name: "scrim", swatch: "bg-scrim" },
];

const textStyles = [
  { name: "band-title", style: "text-band-title", sample: "LIST" },
  { name: "section-title", style: "text-section-title", sample: "SUPERMARKET" },
  { name: "compact-title", style: "text-compact-title", sample: "DISH" },
  { name: "label-en", style: "text-label-en", sample: "WHAT TO COOK" },
  { name: "numeral", style: "text-numeral", sample: "12 / 100" },
  { name: "heading", style: "text-heading", sample: "肉じゃが・2人分" },
  { name: "title", style: "text-title", sample: "買い物リスト" },
  { name: "item", style: "text-item", sample: "牛こま肉" },
  {
    name: "body",
    style: "text-body",
    sample: "材料6品・調味料3品。うち玉ねぎとしょうゆは最近買っています。",
  },
  { name: "caption", style: "text-caption", sample: "2026.12.1 購入・残ってるかも" },
];

const radii = [
  { name: "thumb", shape: "rounded-thumb" },
  { name: "card", shape: "rounded-card" },
  { name: "sheet", shape: "rounded-sheet" },
  { name: "pill", shape: "rounded-pill" },
  { name: "full", shape: "rounded-full" },
];

// 色の値と効いている文字の指定は、テーマの CSS から読んで出す(ページに値を書き写さない)。
const colorValues = ref<Record<string, string>>({});
const textSpecs = ref<Record<string, string>>({});
const samples = useTemplateRef<Array<HTMLElement>>("samples");

onMounted(() => {
  const root = getComputedStyle(document.documentElement);
  colorValues.value = Object.fromEntries(
    colors.map(({ name }) => [name, root.getPropertyValue(`--color-${name}`).trim()]),
  );
  textSpecs.value = Object.fromEntries(
    (samples.value ?? []).map((el) => {
      const s = getComputedStyle(el);
      const family = s.fontFamily.split(",")[0]?.replaceAll('"', "");
      return [el.dataset.name, `${s.fontSize} / ${s.lineHeight} / ${s.fontWeight} / ${family}`];
    }),
  );
});
</script>

<template>
  <main class="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-8">
    <h1 class="text-section-title">TOKENS</h1>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">COLOR</h2>
      <ul class="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <li
          v-for="color in colors"
          :key="color.name"
          class="flex items-center gap-3 rounded-card bg-surface p-3"
        >
          <span :class="color.swatch" class="size-touch shrink-0 rounded-full border border-line" />
          <span class="flex min-w-0 flex-col">
            <span class="text-title">{{ color.name }}</span>
            <span class="text-caption text-ink-muted">{{ colorValues[color.name] }}</span>
          </span>
        </li>
      </ul>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">TYPE</h2>
      <ul class="flex flex-col gap-3">
        <li
          v-for="text in textStyles"
          :key="text.name"
          class="flex flex-col gap-2 rounded-card bg-surface p-4"
        >
          <span class="flex flex-wrap gap-2 text-caption text-ink-muted">
            <span>{{ text.name }}</span>
            <span>{{ textSpecs[text.name] }}</span>
          </span>
          <p ref="samples" :data-name="text.name" :class="text.style">{{ text.sample }}</p>
        </li>
      </ul>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-label-en">RADIUS</h2>
      <ul class="flex flex-wrap gap-4">
        <li v-for="radius in radii" :key="radius.name" class="flex flex-col items-center gap-2">
          <span :class="radius.shape" class="block size-row bg-ink" />
          <span class="text-caption">{{ radius.name }}</span>
        </li>
      </ul>
    </section>
  </main>
</template>
