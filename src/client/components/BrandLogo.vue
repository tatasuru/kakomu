<script setup lang="ts">
// md はサイドバー、sm は SP の帯の上。markOnly はだんごのマークだけ(縮んだ帯)。
withDefaults(defineProps<{ size?: "md" | "sm"; markOnly?: boolean }>(), { size: "md" });
</script>

<!-- だんごのマークと、O をだんごにした KAKOMU の文字。線は currentColor なので、地の色に合わせて文字の色で変える。 -->
<template>
  <span
    role="img"
    aria-label="KAKOMU"
    :class="size === 'md' ? 'gap-2.5' : 'gap-2'"
    class="inline-flex items-center"
  >
    <svg
      viewBox="48 90 544 456"
      :class="size === 'md' ? 'h-10 w-12' : 'h-8 w-9.5'"
      class="shrink-0"
      aria-hidden="true"
    >
      <g stroke="currentColor" stroke-linecap="round">
        <path d="M63 530 575 105" stroke-width="26" />
        <circle cx="448" cy="212" r="85" stroke-width="20" class="fill-pink" />
        <circle cx="320" cy="320" r="85" stroke-width="20" class="fill-ink-inverse" />
        <circle cx="192" cy="426" r="85" stroke-width="20" fill="#8fbe5c" />
      </g>
      <g class="fill-ink">
        <circle cx="424" cy="202" r="12" />
        <circle cx="456" cy="202" r="12" />
        <circle cx="304" cy="309" r="12" />
        <circle cx="336" cy="309" r="12" />
        <circle cx="184" cy="415" r="12" />
        <circle cx="216" cy="415" r="12" />
      </g>
      <g fill="#f7a8c2">
        <ellipse cx="413" cy="232" rx="14" ry="8" fill="#fbc8d8" />
        <ellipse cx="483" cy="232" rx="14" ry="8" fill="#fbc8d8" />
        <ellipse cx="285" cy="338" rx="14" ry="8" />
        <ellipse cx="355" cy="338" rx="14" ry="8" />
        <ellipse cx="157" cy="445" rx="14" ry="8" />
        <ellipse cx="227" cy="445" rx="14" ry="8" />
      </g>
    </svg>
    <span
      v-if="!markOnly"
      aria-hidden="true"
      :class="size === 'md' ? 'text-[26px]' : 'text-[20px]'"
      class="inline-flex items-center font-display leading-none font-extrabold"
    >
      KAK<svg viewBox="0 0 40 40" class="mx-px size-[0.82em]">
        <circle cx="20" cy="20" r="16.5" stroke="currentColor" stroke-width="5" class="fill-pink" />
        <g class="fill-ink">
          <circle cx="16" cy="20" r="2.4" />
          <circle cx="24" cy="20" r="2.4" />
        </g></svg
      >MU
    </span>
  </span>
</template>
