<script setup lang="ts">
import { routeUrl } from "void/routes";
import AppButton from "../../src/client/components/AppButton.vue";
import BandFrame from "../../src/client/components/BandFrame.vue";
import type { Props } from "./index.server";

const { redirect } = defineProps<Props>();

// 戻り先は loader が safeRedirect で確かめた値。メールの画面へそのまま引き継ぐ。
const emailHref = routeUrl("/login/email", {
  query: redirect === "/" ? undefined : { redirect },
});

/**
 * PC の右に大きく描くだんご。玉の形・顔・色は BrandLogo のマークと同じ値で、串だけを外して寄せた。
 * 重ねて1つのかたまりに見せ、両端は目を内側(look)に寄せて真ん中を見させる。3つから選ばせる絵に
 * 見せないため。緑はだんごだけに使う色で、トークンには無い(BrandLogo・NavIcon と同じ値を書く)。
 * 並びは奥から手前の順。あとに描いた真ん中が両端の上に重なる。
 */
const DANGO = [
  { cx: 150, cy: 200, look: 10, body: "fill-pink", blush: "#fbc8d8" },
  { cx: 450, cy: 200, look: -10, body: "fill-[#8fbe5c]", blush: "#f7a8c2" },
  { cx: 300, cy: 140, look: 0, body: "fill-ink-inverse", blush: "#f7a8c2" },
];
</script>

<!-- C1 / E1。Google のボタン(P1-1b)は、キャンバスどおりメールのリンクの上に主のボタンとして入る。
     それまでは入り口が1つしか無いので、メールを主のボタンにする(1画面に1つ。screen-rules §3)。 -->
<template>
  <BandFrame
    band="pink"
    :band-title="'SHARE\nTHE LIST'"
    title="家族の買い物リストを、ひとつに。"
    lead="夫婦や家族で同じリストを見て、買ったらその場でチェック。料理名から材料も出せます。"
  >
    <!-- PC の右の空きには、だんごを大きく描くだけにする。何をするアプリかは左の帯が言葉で言うので、
         こちらは絵で言う。行・カード・小さな丸は、押せる部品に見えるので置かない。
         3つ寄り集まった形は、1つのリストを家族で囲む(KAKOMU)こと。読み上げには出さない。 -->
    <svg
      aria-hidden="true"
      viewBox="50 40 500 265"
      width="500"
      height="265"
      class="mx-auto h-auto w-full max-w-xs max-lg:hidden"
    >
      <g v-for="d in DANGO" :key="d.cx">
        <circle
          :cx="d.cx"
          :cy="d.cy"
          r="85"
          :class="d.body"
          stroke="currentColor"
          stroke-width="20"
        />
        <g class="fill-ink">
          <circle :cx="d.cx + d.look - 16" :cy="d.cy - 10" r="12" />
          <circle :cx="d.cx + d.look + 16" :cy="d.cy - 10" r="12" />
        </g>
        <g :fill="d.blush">
          <ellipse :cx="d.cx - 35" :cy="d.cy + 20" rx="14" ry="8" />
          <ellipse :cx="d.cx + 35" :cy="d.cy + 20" rx="14" ry="8" />
        </g>
      </g>
    </svg>

    <AppButton variant="primary" :href="emailHref" label="メールアドレスで続ける" />
    <!-- PC は絵とロゴに合わせて真ん中寄せ。SP の組み方は変えないので lg から。 -->
    <p class="text-caption text-ink-muted lg:text-center">
      パスワードは使いません。届いた6桁のコードを入れるだけです。
    </p>
  </BandFrame>
</template>
