<script setup lang="ts">
import { computed } from "vue";
import type { Item } from "../../shared/items";
import AppIcon from "../components/AppIcon.vue";
import QuantityStepper from "./QuantityStepper.vue";
import { useLongPress } from "./longPress";
import { formatQuantity } from "./model";

// 買うものの1行(デザインシステムの ListRow)。行全体が購入済みにするボタン(F-3.5)。
// checked は押した後、行を畳むまでの間(取り消し線とチェック)。PC は数量の −/＋ を行に出す(F-4.5)。
// highlighted は、足した・AI が売り場を決めた直後に、どこに入ったかを地の色で少しの間だけ示す。
// scroll-m は、行へ送るときに縮んだ帯と、SP の入力バー・タブの裏に隠れないための余白。
// selecting の間は、行を押すと頼む品目に選ぶ・外す(docs/specs/web-push.md)。印は丸ではなく四角にし、購入済みと見分ける。
// スマホは行の長押しで選ぶ状態に入る(longpress)。長押しだけでは読み上げで使えないので、リストに「選ぶ」ボタンもある。
// requestLabel は頼まれた品目の印(「たつさんから」)。selectable は長押しで選ぶ状態に入れるか(頼める相手がいて、まだ選んでいない)。
const props = defineProps<{
  item: Item;
  checked: boolean;
  highlighted?: boolean;
  selecting?: boolean;
  selected?: boolean;
  requestLabel?: string | null;
  selectable?: boolean;
}>();
const emit = defineEmits<{
  buy: [];
  select: [];
  longpress: [];
  quantity: [quantity: number];
  menu: [opener: HTMLElement];
}>();

const quantity = computed(() => formatQuantity(props.item.quantity, props.item.unit));
const press = useLongPress(
  () => props.selectable,
  () => emit("longpress"),
);

function onClick() {
  if (press.consumeClick()) {
    return;
  }
  if (props.selecting) {
    emit("select");
  } else {
    emit("buy");
  }
}
</script>

<template>
  <li
    :data-item-id="item.id"
    :class="
      highlighted || selected
        ? '[--row-bg:color-mix(in_srgb,var(--color-turquoise)_18%,var(--color-surface))]'
        : '[--row-bg:var(--color-surface)]'
    "
    class="flex scroll-mt-28 items-center gap-1 border-b border-line bg-(--row-bg) max-lg:scroll-mb-44 shadow-[-16px_0_var(--row-bg),16px_0_var(--row-bg)] transition-[background-color,box-shadow] duration-500 last:border-b-0"
  >
    <button
      type="button"
      :aria-pressed="selecting ? selected : checked"
      :aria-label="
        selecting ? `${item.name} ${quantity}を選ぶ` : `${item.name} ${quantity}を購入済みにする`
      "
      class="flex min-h-row min-w-0 flex-1 touch-manipulation items-center gap-3 py-2 text-left select-none [-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="onClick"
      @pointerdown="press.onPointerdown"
      @pointermove="press.onPointermove"
      @pointerup="press.onPointerup"
      @pointercancel="press.onPointercancel"
      @contextmenu="press.onContextmenu"
    >
      <!-- 印は1つの要素にして、頼むモードに入ると丸から四角へ形を変える。チェックはポンと出す。 -->
      <span
        :class="[
          selecting ? 'rounded-thumb' : 'rounded-full',
          selecting && selected
            ? 'border-ink bg-ink text-ink-inverse'
            : checked && !selecting
              ? 'border-turquoise bg-turquoise text-ink'
              : 'border-ink bg-surface text-ink',
        ]"
        class="inline-flex size-6 shrink-0 items-center justify-center border-control transition-[border-radius,background-color,border-color] duration-200 motion-reduce:transition-none"
      >
        <AppIcon
          v-if="selecting ? selected : checked"
          name="check"
          :size="16"
          class="animate-pop motion-reduce:animate-none"
        />
      </span>
      <span class="flex min-w-0 flex-1 flex-col">
        <span
          :class="checked ? 'text-ink-muted line-through' : 'text-ink'"
          class="text-item break-words"
        >
          {{ item.name }}
        </span>
        <!-- AI が決めた売り場は、人が移すまで「AIが判定」と出す。違っていたら、メニューの「売り場を移す」で直せる。 -->
        <span
          v-if="item.dishName || item.assignedBy === 'ai' || requestLabel"
          class="flex flex-wrap gap-x-2 text-caption text-ink-muted"
        >
          <span v-if="requestLabel" class="text-ink">{{ requestLabel }}</span>
          <span v-if="item.dishName">{{ item.dishName }}用</span>
          <span v-if="item.assignedBy === 'ai'">AIが判定</span>
        </span>
      </span>
      <span class="shrink-0 text-body lg:hidden">{{ quantity }}</span>
    </button>
    <template v-if="!selecting">
      <QuantityStepper
        class="max-lg:hidden"
        :name="item.name"
        :quantity="item.quantity"
        :unit="item.unit"
        @change="(next) => emit('quantity', next)"
      />
      <button
        type="button"
        aria-haspopup="true"
        :aria-label="`${item.name}の数量・お店・削除`"
        class="-mr-3 inline-flex size-touch shrink-0 items-center justify-center rounded-full text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        @click="emit('menu', $event.currentTarget as HTMLElement)"
      >
        <AppIcon name="more" :size="20" />
      </button>
    </template>
  </li>
</template>
