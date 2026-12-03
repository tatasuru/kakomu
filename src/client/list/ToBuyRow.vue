<script setup lang="ts">
import { computed } from "vue";
import type { Item } from "../../shared/items";
import AppIcon from "../components/AppIcon.vue";
import QuantityStepper from "./QuantityStepper.vue";
import { formatQuantity } from "./model";

// 買うものの1行(デザインシステムの ListRow)。行全体が購入済みにするボタン(F-3.5)。
// checked は押した後、行を畳むまでの間(取り消し線とチェック)。PC は数量の −/＋ を行に出す(F-4.5)。
// highlighted は、足した・AI が売り場を決めた直後に、どこに入ったかを地の色で少しの間だけ示す。
// scroll-m は、行へ送るときに縮んだ帯と、SP の入力バー・タブの裏に隠れないための余白。
const props = defineProps<{ item: Item; checked: boolean; highlighted?: boolean }>();
const emit = defineEmits<{ buy: []; quantity: [quantity: number]; menu: [opener: HTMLElement] }>();

const quantity = computed(() => formatQuantity(props.item.quantity, props.item.unit));
</script>

<template>
  <li
    :data-item-id="item.id"
    :class="
      highlighted
        ? '[--row-bg:color-mix(in_srgb,var(--color-turquoise)_18%,var(--color-surface))]'
        : '[--row-bg:var(--color-surface)]'
    "
    class="flex scroll-mt-28 items-center gap-1 border-b border-line bg-(--row-bg) max-lg:scroll-mb-44 shadow-[-16px_0_var(--row-bg),16px_0_var(--row-bg)] transition-[background-color,box-shadow] duration-500 last:border-b-0"
  >
    <button
      type="button"
      :aria-pressed="checked"
      :aria-label="`${item.name} ${quantity}を購入済みにする`"
      class="flex min-h-row min-w-0 flex-1 items-center gap-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="emit('buy')"
    >
      <span
        :class="checked ? 'border-turquoise bg-turquoise' : 'border-ink bg-surface'"
        class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border-control text-ink"
      >
        <AppIcon v-if="checked" name="check" :size="16" />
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
          v-if="item.dishName || item.assignedBy === 'ai'"
          class="flex flex-wrap gap-x-2 text-caption text-ink-muted"
        >
          <span v-if="item.dishName">{{ item.dishName }}用</span>
          <span v-if="item.assignedBy === 'ai'">AIが判定</span>
        </span>
      </span>
      <span class="shrink-0 text-body lg:hidden">{{ quantity }}</span>
    </button>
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
      :aria-label="`${item.name}の数量・売り場・削除`"
      class="-mr-3 inline-flex size-touch shrink-0 items-center justify-center rounded-full text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      @click="emit('menu', $event.currentTarget as HTMLElement)"
    >
      <AppIcon name="more" :size="20" />
    </button>
  </li>
</template>
