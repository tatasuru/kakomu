<script setup lang="ts">
import { Link } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed } from "vue";
import type { Item } from "../../shared/items";
import { UNITS } from "../../shared/units";
import type { Unit } from "../../shared/units";
import QuantityStepper from "./QuantityStepper.vue";
import { moveTargets, quantityForUnit } from "./model";
import type { ListStore } from "./model";

// 品目の「…」の中身(F-4.5・F-3.8・F-3.9)。スマホはシート、PC はメニューに入れる。
// PC は行に −/＋ があるので、数量の −/＋ はシートにだけ出す(withStepper)。
const props = defineProps<{
  item: Item;
  stores: ReadonlyArray<ListStore>;
  groupId: string;
  withStepper: boolean;
}>();
const emit = defineEmits<{
  quantity: [quantity: number, unit: Unit];
  move: [storeId: string | null, storeName: string];
  remove: [];
}>();

const targets = computed(() => moveTargets(props.item, props.stores));
const storesHref = computed(() =>
  routeUrl("/g/[groupId]/stores", { params: { groupId: props.groupId } }),
);

function pickUnit(unit: Unit) {
  if (unit !== props.item.unit) {
    emit("quantity", quantityForUnit(props.item.quantity, props.item.unit, unit), unit);
  }
}

const actionClass =
  "flex min-h-touch items-center rounded-pill px-4 text-left text-title focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";
</script>

<template>
  <div class="flex flex-col gap-3">
    <div v-if="withStepper" class="flex items-center justify-between gap-3">
      <p class="flex items-baseline gap-2">
        <span class="text-label-en">QUANTITY</span>
        <span class="text-caption text-ink-muted">数量</span>
      </p>
      <QuantityStepper
        :name="item.name"
        :quantity="item.quantity"
        :unit="item.unit"
        @change="(quantity) => emit('quantity', quantity, item.unit)"
      />
    </div>

    <div role="group" aria-label="単位" class="flex flex-wrap gap-1">
      <button
        v-for="unit in UNITS"
        :key="unit"
        type="button"
        :aria-pressed="unit === item.unit"
        :class="unit === item.unit ? 'bg-ink text-ink-inverse' : 'bg-surface text-ink'"
        class="min-h-touch min-w-touch rounded-pill border-control border-ink px-3 text-body focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        @click="pickUnit(unit)"
      >
        {{ unit || "なし" }}
      </button>
    </div>

    <div class="flex flex-col border-t border-line pt-2">
      <p class="px-4 text-caption text-ink-muted">売り場を移す</p>
      <button
        v-for="target in targets"
        :key="target.storeId ?? 'other'"
        type="button"
        :class="actionClass"
        @click="emit('move', target.storeId, target.name)"
      >
        「{{ target.name }}」に移す
      </button>
      <p class="px-4 text-caption text-ink-muted">
        移した品目は、次からこのグループでは移した先に入ります。
      </p>
      <Link :href="storesHref" :class="actionClass" class="underline">売り場を追加・編集する</Link>
    </div>

    <div class="flex flex-col border-t border-line pt-2">
      <button type="button" :class="actionClass" class="text-error" @click="emit('remove')">
        リストから消す
      </button>
    </div>
  </div>
</template>
