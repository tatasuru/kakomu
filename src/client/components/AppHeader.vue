<script setup lang="ts">
import { useParams, useShared } from "@void/vue";
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";
import type { Href } from "void/routes";
import AccountMenu from "./AccountMenu.vue";
import AppButton from "./AppButton.vue";
import BrandLogo from "./BrandLogo.vue";
import {
  COMPACT_SCALE,
  SLOT_FADE,
  canCollapse,
  collapseProgress,
  collapseTail,
  collapsedShift,
  compactTitleWidth,
} from "./headerCollapse";
import type { HeaderLayout } from "./headerCollapse";

type Band = "pink" | "turquoise" | "orange" | "sky" | "navy" | "ink";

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
  // 画面の中のモード(リストで頼む品目を選ぶ間)。帯の色を替えて、いつもの画面でないことを伝える。
  ink: { band: "bg-ink fill-ink", text: "text-ink-inverse", bandTitle: "" },
} satisfies Record<Band, { band: string; text: string; bandTitle: string }>;

// グループの中の画面では、右上に自分のアバターを、縮んだ帯でも出す。押すとメニューが開く(AccountMenu)。
// グループの一覧は loader が shared に入れる(src/server/page.ts)。グループの外の画面では空なので出さない。
const params = useParams();
const shared = useShared();
const me = computed(() => shared.myGroups?.find((group) => group.id === params.groupId));

const root = useTemplateRef<HTMLElement>("root");
const bandTitleEl = useTemplateRef<HTMLElement>("bandTitleEl");
const titleEl = useTemplateRef<HTMLElement>("titleEl");
const compactTitleEl = useTemplateRef<HTMLElement>("compactTitleEl");
const backEl = useTemplateRef<HTMLElement>("backEl");
const markEl = useTemplateRef<HTMLElement>("markEl");
const accountMenu = useTemplateRef("accountMenu");

const layout = ref<HeaderLayout | null>(null);
// 縮んだときの位置。寸法を測るまでは null で、帯は広がったまま動かさない。
const shift = computed(() => (layout.value ? collapsedShift(layout.value) : null));
// 縮んだ帯で和文の見出しに使える幅(px)。
const compactWidth = ref<number | null>(null);
// 和文の見出しが長く、縮むときに1行の見出しへ替えるか。短い見出しは同じ文字をそのまま動かす。
const swapTitle = ref(false);
// 縮み終わるまでのスクロールの量(px)。帯の地が上がる量と同じ。
const range = computed(() => (shift.value ? -shift.value.band : 0));
// 縮み切るだけスクロールできるページか。ページの長さや画面の高さが変わったら測り直す。
const collapsible = ref(false);

// slot の中身が消えた後は、見えない操作を押したり Tab で移ったりできないよう inert にする。
const faded = ref(false);
// scroll-driven animations を知らないブラウザでは、縮み具合を JS で --collapse-p・--slot-p に書く(app.css)。
const progress = ref(0);
const slotProgress = ref(0);
const scrollDriven = typeof CSS !== "undefined" && CSS.supports("animation-timeline: scroll()");

// ページの下に足す余白(px)。--collapse-tail に書き、入れる場所は app.css が決める。
// 画面を移ると前の帯が入れた値が残っていることがあるので、自分の変数に持たず、いま入っている値を読む。
const TAIL = "--collapse-tail";
const currentTail = () =>
  Number.parseFloat(document.documentElement.style.getPropertyValue(TAIL)) || 0;

function setTail(px: number) {
  if (px !== currentTail()) {
    document.documentElement.style.setProperty(TAIL, `${px}px`);
  }
}

function measurePage() {
  // 足した余白を除いた、ページの本来のスクロールの量から決める。
  const scrollable = document.documentElement.scrollHeight - window.innerHeight - currentTail();
  const nextTail = collapseTail(scrollable, range.value);
  setTail(nextTail);
  collapsible.value = canCollapse(scrollable + nextTail, range.value);
  onScroll();
}

function onScroll() {
  const slot = collapsible.value ? collapseProgress(window.scrollY, SLOT_FADE) : 0;
  faded.value = slot >= 1;
  if (!scrollDriven) {
    progress.value = collapseProgress(window.scrollY, range.value);
    slotProgress.value = slot;
  }
}

const box = (el: HTMLElement) => ({ top: el.offsetTop, height: el.offsetHeight });

// 縮んだときの位置は、広がった帯の実寸から決める(戻るボタンの有無などで変わるため)。
// ResizeObserver はレイアウトの後に呼ばれるので、ここで寸法を読んでもレイアウトのやり直しは起きない。
let observer: ResizeObserver | undefined;

onMounted(() => {
  observer = new ResizeObserver(() => {
    if (!root.value || !bandTitleEl.value || !titleEl.value || !compactTitleEl.value) {
      return;
    }
    const lineHeight = compactTitleEl.value.offsetHeight;
    const avatarEl = accountMenu.value?.button;
    const nextLayout: HeaderLayout = {
      height: root.value.offsetHeight,
      bandTitle: box(bandTitleEl.value),
      title: { top: titleEl.value.offsetTop, height: lineHeight },
      back: backEl.value ? box(backEl.value) : null,
      avatar: avatarEl ? box(avatarEl) : null,
    };
    layout.value = nextLayout;
    const available = compactTitleWidth(
      root.value.offsetWidth,
      collapsedShift(nextLayout).x,
      (avatarEl ?? markEl.value)?.offsetWidth ?? 0,
    );
    compactWidth.value = available;
    // scrollWidth は「…」で切る前の幅。広がった帯で折り返しているときも、縮んだ帯では1行にする。
    swapTitle.value =
      compactTitleEl.value.scrollWidth > available || titleEl.value.offsetHeight > lineHeight;
    measurePage();
  });
  if (root.value) {
    observer.observe(root.value);
  }
  // 帯の高さが同じまま見出しだけ替わったとき(リストの頼むモード)も、1行に収まるかを測り直す。
  if (compactTitleEl.value) {
    observer.observe(compactTitleEl.value);
  }
  // 品目が読み込まれるなどでページが伸び縮みしたら、縮めてよいかを測り直す。
  observer.observe(document.body);
  measurePage();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", measurePage, { passive: true });
});

onBeforeUnmount(() => {
  observer?.disconnect();
  setTail(0);
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("resize", measurePage);
});

// 縮むときに変えるのは transform(translate・scale)と opacity だけで、帯の高さは変えない(screen-rules §7)。
// 縮んだ位置を CSS 変数で渡し、そこまでの動きは app.css の [data-collapse] がスクロールに合わせて付ける。
// SP は上の端の黒い帯(--status-strip、app.css)の下から測る。
const belowSafeArea = (px: number) =>
  `calc(env(safe-area-inset-top) + var(--status-strip, 0px) + ${px}px)`;
const to = (y: number, x = 0, scale = 1) => ({
  "--to-x": `${x}px`,
  "--to-y": belowSafeArea(y),
  "--to-scale": String(scale),
});
const rootStyle = computed(() =>
  shift.value
    ? {
        "--collapse-range": `${range.value}px`,
        "--collapse-p": String(progress.value),
        "--slot-p": String(slotProgress.value),
      }
    : undefined,
);
</script>

<template>
  <header
    ref="root"
    :data-collapsible="shift && collapsible ? '' : undefined"
    :style="rootStyle"
    :class="BAND_CLASS[band].text"
    class="pointer-events-none sticky top-0 z-10 transition-colors duration-300 motion-reduce:transition-none"
  >
    <!-- ステータスバーの色を決める黒い帯(下のタブと同じ黒)。iOS 26 は theme-color を読まず、画面の上の端
         (上から 4px・横の中央)にある幅いっぱいの fixed の要素の背景色を拾う。拾うのはページを読み込んだときだけで、
         画面を移っても(要素を作り直しても、高さを揺らしても)拾い直さないので、帯の色には合わせず1色に決める。
         10px より高くないと背景色で読まれない。縮んだ帯の見出しは上から 12px に来るので、高さ 12px までなら重ならない。
         WebKit は押下の判定と同じ方法で上の端の要素を探すので、pointer-events-none にはしない(上の 12px は押せる物が無い)。
         ホーム画面から開いたときだけ出す。iPhone の Chrome などは上に自分の枠を描き、帯が枠の下に黒い線として見えるだけになる。
         Safari のタブでは、ステータスバーは読み込んだ画面の帯の色のまま残る。 -->
    <div
      aria-hidden="true"
      class="fixed inset-x-0 top-0 z-10 hidden h-3 bg-ink standalone:block lg:hidden"
    />
    <!-- 帯の地。上がった帯より下は透けるので、下の内容を押せるよう、帯の地・戻るボタン・slot だけが押下を受ける。 -->
    <div
      aria-hidden="true"
      data-collapse="shift"
      :class="BAND_CLASS[band].band"
      :style="shift && to(shift.band)"
      class="pointer-events-auto absolute inset-0 transition-[background-color,fill] duration-300 will-change-transform motion-reduce:transition-none"
    >
      <svg
        data-collapse="fade-out"
        class="absolute top-full left-1/2 -translate-x-1/2 overflow-visible will-change-opacity"
        width="32"
        height="16"
        viewBox="0 0 32 16"
      >
        <!-- 帯との境目に線が出ないよう、上へ 1 だけ重ねる。 -->
        <path d="M0 -1H32V0L16 16L0 0Z" />
      </svg>
    </div>

    <!-- SP のロゴ。広がった帯では見出しの上にロゴの全体を出す。アバターの無いグループの外の画面では、縮んだ帯の
         右端にだんごのマークだけを出す。PC はサイドバーに出す。 -->
    <div
      v-if="!me"
      ref="markEl"
      aria-hidden="true"
      data-collapse="fade-in"
      :style="shift && { top: belowSafeArea(shift.middle) }"
      class="absolute top-0 right-4 -translate-y-1/2 opacity-0 will-change-opacity lg:hidden"
    >
      <BrandLogo size="sm" mark-only />
    </div>

    <!-- 自分のアバター。SP はロゴの行の右端(縦の中央をロゴにそろえる)、PC は帯の右上。縮んだ帯でも消さず、
         見出しの2行の縦の中央へ動かす。 -->
    <AccountMenu
      v-if="me"
      ref="accountMenu"
      :group="me"
      data-collapse="shift"
      :style="shift && to(shift.avatar)"
      class="pointer-events-auto absolute top-[env(safe-area-inset-top)] right-2.5 z-1 mt-1.5 inline-flex size-touch items-center justify-center rounded-full will-change-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink standalone:mt-4.5 lg:top-0 lg:right-6 lg:mt-4"
    />

    <!-- SP はロゴの行が上の余白を兼ねるので、上はセーフエリアだけ空ける。ホーム画面のアプリでは、ロゴの行の上を
         黒い帯(12px)の下に 12px 空くよう pt-6 にする。PC は今までどおり。 -->
    <div
      class="relative flex items-end justify-between gap-4 px-4 pt-[env(safe-area-inset-top)] pb-8 lg:pt-safe-top"
    >
      <div class="flex min-w-0 flex-col gap-1">
        <div
          data-collapse="fade-out"
          class="mb-4 pt-3 will-change-opacity standalone:pt-6 lg:hidden"
        >
          <BrandLogo size="sm" />
        </div>
        <div
          v-if="back"
          ref="backEl"
          data-collapse="shift"
          :style="shift && to(shift.back)"
          class="pointer-events-auto mb-3 self-start will-change-transform"
        >
          <AppButton v-if="'href' in back" variant="back" :href="back.href" :label="back.label" />
          <AppButton v-else variant="back" :label="back.label" @click="back.onClick" />
        </div>
        <span
          ref="bandTitleEl"
          aria-hidden="true"
          :data-collapse="back ? 'shift-aside' : 'shift'"
          :class="BAND_CLASS[band].bandTitle"
          :style="shift && to(shift.bandTitle, shift.x, COMPACT_SCALE)"
          class="origin-top-left text-band-title whitespace-pre-line will-change-transform"
        >
          <!-- 見出しが替わる(リストの頼むモード)ときは、前の見出しが上へ抜け、次が下から入る。 -->
          <Transition
            mode="out-in"
            enter-from-class="translate-y-3 opacity-0"
            enter-active-class="transition duration-250 ease-out motion-reduce:transition-none"
            leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
            leave-to-class="-translate-y-3 opacity-0"
          >
            <span :key="bandTitle" class="inline-block">{{ bandTitle }}</span>
          </Transition>
        </span>
        <h1
          ref="titleEl"
          :data-collapse="back ? 'shift-aside' : 'shift'"
          :style="shift && to(shift.title, shift.x)"
          class="relative text-title will-change-transform"
        >
          <span :data-collapse="swapTitle ? 'fade-out' : undefined" class="block">
            <Transition
              mode="out-in"
              enter-from-class="translate-y-2 opacity-0"
              enter-active-class="transition duration-250 ease-out motion-reduce:transition-none"
              leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
              leave-to-class="-translate-y-2 opacity-0"
            >
              <span :key="title" class="inline-block">{{ title }}</span>
            </Transition>
          </span>
          <!-- 縮んだ帯に出す1行の見出し。長い見出しは、広がった帯では折り返して全部見せ、縮むときにこちらへ替えて、
               右端のアバター(グループの外ではだんごのマーク)に重ならないよう「…」で切る。 -->
          <span
            ref="compactTitleEl"
            aria-hidden="true"
            :data-collapse="swapTitle ? 'title-in' : undefined"
            :style="compactWidth === null ? undefined : { maxWidth: `${compactWidth}px` }"
            class="absolute top-0 left-0 w-max max-w-full truncate opacity-0 select-none"
          >
            {{ title }}
          </span>
        </h1>
        <div
          v-if="$slots.default"
          data-collapse="slot"
          :inert="faded"
          class="pointer-events-auto mt-2 will-change-opacity"
        >
          <slot />
        </div>
      </div>
      <div
        v-if="$slots.aside"
        data-collapse="slot"
        :inert="faded"
        class="pointer-events-auto shrink-0 will-change-opacity"
      >
        <slot name="aside" />
      </div>
    </div>
  </header>
</template>
