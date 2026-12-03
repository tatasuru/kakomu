<script setup lang="ts">
import { Link } from "@void/vue";
import { computed } from "vue";
import type { Href } from "void/routes";
import AppIcon from "./AppIcon.vue";

type Variant = "primary" | "secondary" | "back" | "danger";

// href があればリンク(<a>)、なければ <button>。処理中と押せない状態は <button> だけが持つ。
// 処理中は文言を替えるので、busy を使うなら busyLabel も要る。
type AsLink = { href: Href; type?: never; disabled?: never; busy?: never; busyLabel?: never };
type AsButton = { href?: never; type?: "button" | "submit"; disabled?: boolean } & (
  | { busy?: never; busyLabel?: never }
  | { busy: boolean; busyLabel: string }
);
type Props = { variant: Variant; label: string } & (AsLink | AsButton);

const props = defineProps<Props>();

// 形はデザインシステムの Button。戻るは文字を出さず、label を読み上げの名前にする。
// 戻るの枠と矢印は currentColor で、置いた場所の文字色(navy の帯なら ink-inverse)に合わせる。
const VARIANT_CLASS = {
  primary:
    "min-h-button justify-between gap-3 rounded-pill bg-ink pr-3 pl-6 text-left text-item text-ink-inverse focus-visible:outline-ink",
  secondary:
    "min-h-input justify-center rounded-pill border-control border-ink px-6 text-title text-ink focus-visible:outline-ink",
  back: "size-touch justify-center rounded-full border-control border-current focus-visible:outline-current",
  danger:
    "min-h-input justify-center rounded-pill border-control border-error px-6 text-title text-error focus-visible:outline-error",
} satisfies Record<Variant, string>;

const elementAttrs = computed(() =>
  props.href
    ? { href: props.href }
    : {
        type: props.type ?? "button",
        disabled: props.disabled || props.busy,
        "aria-busy": props.busy || undefined,
      },
);
</script>

<template>
  <component
    :is="href ? Link : 'button'"
    v-bind="elementAttrs"
    :aria-label="variant === 'back' ? label : undefined"
    :class="VARIANT_CLASS[variant]"
    class="group inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:border-disabled disabled:bg-disabled disabled:text-ink-muted"
  >
    <AppIcon v-if="variant === 'back'" name="arrow-left" :size="20" />
    <!-- 2つの文言を同じマスに重ね、幅を長いほうに合わせる。処理中に文言が替わっても幅が変わらない。 -->
    <span v-else class="grid">
      <span :class="{ invisible: busy }" class="col-start-1 row-start-1">{{ label }}</span>
      <span v-if="busyLabel" :class="{ invisible: !busy }" class="col-start-1 row-start-1">
        {{ busyLabel }}
      </span>
    </span>
    <span
      v-if="variant === 'primary'"
      class="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-ink group-disabled:text-ink-muted"
    >
      <AppIcon name="arrow-right" :size="16" />
    </span>
  </component>
</template>
