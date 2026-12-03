<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import type { Href } from "void/routes";
import AppButton from "./AppButton.vue";
import BrandLogo from "./BrandLogo.vue";
import { COMPACT_SCALE, collapsedShift, nextCollapsed } from "./headerCollapse";
import type { HeaderLayout } from "./headerCollapse";

type Band = "pink" | "turquoise" | "orange" | "sky" | "navy";

const props = defineProps<{
  band: Band;
  /** 英字の大見出し。和文の見出しの対訳なので、読み上げには出さない。`\n` の所で改行する。 */
  bandTitle: string;
  /** 和文の見出し。画面の h1 になる。 */
  title: string;
  /** 戻るボタン。href があればリンク、無ければ onClick を呼ぶボタン(同じページの中で戻るとき)。 */
  back?: { href: Href; label: string } | { label: string; onClick: () => void };
}>();

// 帯の色と、帯の上の文字の色(screen-rules §0.4)。pink の上の白は英字の大見出しだけ。
const BAND_CLASS = {
  pink: { band: "bg-pink fill-pink", text: "text-ink", bandTitle: "text-ink-inverse" },
  turquoise: { band: "bg-turquoise fill-turquoise", text: "text-ink", bandTitle: "" },
  orange: { band: "bg-orange fill-orange", text: "text-ink", bandTitle: "" },
  sky: { band: "bg-sky fill-sky", text: "text-ink", bandTitle: "" },
  navy: { band: "bg-navy fill-navy", text: "text-ink-inverse", bandTitle: "" },
} satisfies Record<Band, { band: string; text: string; bandTitle: string }>;

// 端末の上の端(iPhone のステータスバーやアイランドの周り、ブラウザの上の枠)の色を、帯の色にそろえる。
// void.config.ts の head に置くと、Void が画面を移るたびに設定の値へ戻すので、自分で足した meta を書き換える。
function syncThemeColor(band: Band) {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.insertAdjacentElement("beforeend", meta);
  }
  meta.content = getComputedStyle(document.documentElement)
    .getPropertyValue(`--color-${band}`)
    .trim();
}

const root = useTemplateRef<HTMLElement>("root");
const bandTitleEl = useTemplateRef<HTMLElement>("bandTitleEl");
const titleEl = useTemplateRef<HTMLElement>("titleEl");
const backEl = useTemplateRef<HTMLElement>("backEl");

const collapsed = ref(false);
const layout = ref<HeaderLayout | null>(null);

function onScroll() {
  collapsed.value = nextCollapsed(collapsed.value, window.scrollY);
}

const box = (el: HTMLElement) => ({ top: el.offsetTop, height: el.offsetHeight });

// 縮んだときの位置は、広がった帯の実寸から決める(和文の見出しの折り返しや戻るボタンの有無で変わるため)。
// ResizeObserver はレイアウトの後に呼ばれるので、ここで寸法を読んでもレイアウトのやり直しは起きない。
let observer: ResizeObserver | undefined;

watch(() => props.band, syncThemeColor);

onMounted(() => {
  syncThemeColor(props.band);
  observer = new ResizeObserver(() => {
    if (!root.value || !bandTitleEl.value || !titleEl.value) {
      return;
    }
    layout.value = {
      height: root.value.offsetHeight,
      bandTitle: box(bandTitleEl.value),
      title: box(titleEl.value),
      back: backEl.value ? box(backEl.value) : null,
    };
  });
  if (root.value) {
    observer.observe(root.value);
  }
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
});

onBeforeUnmount(() => {
  observer?.disconnect();
  window.removeEventListener("scroll", onScroll);
});

// 縮むときに変えるのは transform(translate・scale)と opacity だけで、帯の高さは変えない(screen-rules §7)。
const shift = computed(() =>
  collapsed.value && layout.value ? collapsedShift(layout.value) : null,
);
const belowSafeArea = (px: number) => `calc(env(safe-area-inset-top) + ${px}px)`;
</script>

<template>
  <header
    ref="root"
    class="sticky top-0 z-10"
    :class="[BAND_CLASS[band].text, { 'pointer-events-none': collapsed }]"
  >
    <!-- ステータスバーの下に、帯と同じ色の固定の地を敷く。iOS は画面の上の端にある固定の要素の色で上の端を塗り、
         見つからないとぼかしをかける。帯の地は縮むときに動くので、色はこの固定の地に持たせる。 -->
    <div
      aria-hidden="true"
      :class="BAND_CLASS[band].band"
      class="fixed inset-x-0 top-0 h-[env(safe-area-inset-top)] lg:hidden"
    />
    <!-- 帯の地。縮んだ帯より下は透けるので、下の内容を押せるよう帯の地と戻るボタンだけが押下を受ける。 -->
    <div
      aria-hidden="true"
      :class="BAND_CLASS[band].band"
      :style="shift && { translate: `0 ${belowSafeArea(shift.band)}` }"
      class="pointer-events-auto absolute inset-0 transition-transform duration-300 ease-out will-change-transform"
    >
      <svg
        :class="{ 'opacity-0': collapsed }"
        class="absolute top-full left-1/2 -translate-x-1/2 overflow-visible transition-opacity duration-200 will-change-opacity"
        width="32"
        height="16"
        viewBox="0 0 32 16"
      >
        <!-- 帯との境目に線が出ないよう、上へ 1 だけ重ねる。 -->
        <path d="M0 -1H32V0L16 16L0 0Z" />
      </svg>
    </div>

    <!-- SP のロゴ。広がった帯では見出しの上にロゴの全体、縮んだ帯では右端にだんごのマークだけを出す。PC はサイドバーに出す。 -->
    <div
      aria-hidden="true"
      :style="shift && { top: belowSafeArea(shift.middle) }"
      :class="collapsed ? 'opacity-100' : 'opacity-0'"
      class="absolute top-0 right-4 -translate-y-1/2 transition-opacity duration-200 will-change-opacity lg:hidden"
    >
      <BrandLogo size="sm" mark-only />
    </div>

    <!-- SP はロゴの行が上の余白を兼ねるので、上はセーフエリアだけ空ける。PC は今までどおり。 -->
    <div
      class="relative flex items-end justify-between gap-4 px-4 pt-[env(safe-area-inset-top)] pb-8 lg:pt-safe-top"
    >
      <div class="flex min-w-0 flex-col gap-1">
        <div
          :class="{ 'opacity-0': collapsed }"
          class="mb-4 pt-3 transition-opacity duration-200 will-change-opacity lg:hidden"
        >
          <BrandLogo size="sm" />
        </div>
        <div
          v-if="back"
          ref="backEl"
          :style="shift && { translate: `0 ${belowSafeArea(shift.back)}` }"
          class="pointer-events-auto mb-3 self-start transition-transform duration-300 ease-out will-change-transform"
        >
          <AppButton v-if="'href' in back" variant="back" :href="back.href" :label="back.label" />
          <AppButton v-else variant="back" :label="back.label" @click="back.onClick" />
        </div>
        <span
          ref="bandTitleEl"
          aria-hidden="true"
          :class="BAND_CLASS[band].bandTitle"
          :style="
            shift && {
              translate: `${shift.x}px ${belowSafeArea(shift.bandTitle)}`,
              scale: COMPACT_SCALE,
            }
          "
          class="origin-top-left text-band-title whitespace-pre-line transition-transform duration-300 ease-out will-change-transform"
        >
          {{ bandTitle }}
        </span>
        <h1
          ref="titleEl"
          :style="shift && { translate: `${shift.x}px ${belowSafeArea(shift.title)}` }"
          class="text-title transition-transform duration-300 ease-out will-change-transform"
        >
          {{ title }}
        </h1>
        <div
          v-if="$slots.default"
          :inert="collapsed"
          :class="{ 'opacity-0': collapsed }"
          class="mt-2 transition-opacity duration-200 will-change-opacity"
        >
          <slot />
        </div>
      </div>
      <div
        v-if="$slots.aside"
        :inert="collapsed"
        :class="{ 'opacity-0': collapsed }"
        class="shrink-0 transition-opacity duration-200 will-change-opacity"
      >
        <slot name="aside" />
      </div>
    </div>
  </header>
</template>
