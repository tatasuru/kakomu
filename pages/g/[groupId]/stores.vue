<script setup lang="ts">
import { useParams } from "@void/vue";
import { FetchError } from "void/client";
import { fetch } from "../../../src/client/navCache";
import { routeUrl } from "void/routes";
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef } from "vue";
import AppBottomSheet from "../../../src/client/components/AppBottomSheet.vue";
import AppButton from "../../../src/client/components/AppButton.vue";
import AppHeader from "../../../src/client/components/AppHeader.vue";
import AppIcon from "../../../src/client/components/AppIcon.vue";
import { TEXT_FIELD_CLASS } from "../../../src/client/formStyles";
import { STORE_KIND_EN } from "../../../src/client/list/model";
import { showToast } from "../../../src/client/toast";
import { storeNameSchema } from "../../../src/shared/schemas";
import {
  MAX_STORES,
  OTHER_STORE_NAME,
  STORE_KIND_NAMES,
  STORE_KINDS,
} from "../../../src/shared/stores";
import type { StoreKind } from "../../../src/shared/stores";
import type { Props } from "./stores.server";

const props = defineProps<Props>();
const params = useParams<"/g/[groupId]">();

/** 画面の1行。key は Vue の行の目印で、保存済みの行は id、足したばかりの行は仮の値。 */
type Row = { key: string; id?: string; name: string; kind: StoreKind | null; visible: boolean };
type SavedStore = Props["stores"][number];

const toRows = (stores: ReadonlyArray<SavedStore>): Array<Row> =>
  stores.map(({ id, name, kind, visible }) => ({ key: id, id, name, kind, visible }));
const snapshot = (list: ReadonlyArray<Row>) =>
  JSON.stringify(list.map(({ id, name, kind, visible }) => [id, name.trim(), kind, visible]));

/** 種類の選択肢。種類はリストの英字の見出し(SUPERMARKET など)と辞書の振り分けに使う。 */
const KIND_OPTIONS: ReadonlyArray<{ kind: StoreKind | null; label: string }> = [
  { kind: null, label: "種類なし" },
  ...STORE_KINDS.map((kind) => ({ kind, label: STORE_KIND_NAMES[kind] })),
];

const title = `${props.groupName}のお店`;
// 売り場の編集の入り口はメンバーの画面(C4)とサイドバーなので、戻る先は C4 にする。
const back = {
  href: routeUrl("/g/[groupId]/members", { params }),
  label: "メンバー・グループの設定に戻る",
};

const rows = ref<Array<Row>>(toRows(props.stores));
/** 最後に保存した売り場。保存のときに、ここにあって rows に無い行を deletedIds にする。 */
const savedStores = ref<ReadonlyArray<SavedStore>>(props.stores);
const saved = ref(snapshot(rows.value));
const dirty = computed(() => snapshot(rows.value) !== saved.value);
const full = computed(() => rows.value.length >= MAX_STORES);

let lastNewKey = 0;
const draft = ref("");
const draftKind = ref<StoreKind | null>(null);
const draftError = ref("");
/** 名前のエラーを出す行。項目を離れたときと保存を押したときに足す(screen-rules §5)。 */
const checkedKeys = ref<Set<string>>(new Set());
const visibleError = ref("");
const saveError = ref("");
const saving = ref(false);
/** 並べ替えの結果を読み上げる文。 */
const announcement = ref("");

const NAME_EMPTY = "お店の名前を入力してください。";
const NAME_RESERVED = `「${OTHER_STORE_NAME}」はお店の名前に使えません。`;
const NAME_DUPLICATE = "同じ名前のお店があります。";

/** 名前のエラーの文。ほかの行(exceptKey 以外)と同じ名前も断る。 */
function nameError(name: string, exceptKey?: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return NAME_EMPTY;
  }
  if (!storeNameSchema.safeParse(trimmed).success) {
    return NAME_RESERVED;
  }
  const taken = rows.value.some((row) => row.key !== exceptKey && row.name.trim() === trimmed);
  return taken ? NAME_DUPLICATE : "";
}

const rowError = (row: Row) => (checkedKeys.value.has(row.key) ? nameError(row.name, row.key) : "");

function checkRow(key: string) {
  checkedKeys.value = new Set(checkedKeys.value).add(key);
}

// v-model は日本語の変換中に値を渡さないので、変換前の文字の分だけ欄の幅が広がらない。打つたびに受け取る。
function onNameInput(row: Row, event: Event) {
  row.name = (event.target as HTMLInputElement).value;
  checkedKeys.value.delete(row.key);
}

/** 表示中の最後の1つを非表示にする・消すときは、文言を出して断る。 */
function keepsVisible(row: Row): boolean {
  if (row.visible && rows.value.filter((other) => other.visible).length <= 1) {
    visibleError.value = "表示するお店は1つ以上必要です。";
    return false;
  }
  visibleError.value = "";
  return true;
}

function toggleVisible(row: Row) {
  if (keepsVisible(row)) {
    row.visible = !row.visible;
  }
}

/** 鉛筆のボタン。名前の欄に入り、カーソルを名前の後ろに置く。 */
function editName(key: string) {
  const input = document.querySelector<HTMLInputElement>(`#name-${CSS.escape(key)}`);
  input?.focus();
  input?.setSelectionRange(input.value.length, input.value.length);
}

/** 確かめのシートで消そうとしている、保存済みの行。 */
const deleting = ref<Row | null>(null);
const sheetOpen = ref(false);

/** 保存済みの行は、品目が「その他」に移ることをシートで確かめる。足したばかりの行は品目が無いので、すぐ消す。 */
function askDelete(row: Row) {
  if (!keepsVisible(row)) {
    return;
  }
  if (row.id === undefined) {
    void removeRow(row);
    return;
  }
  deleting.value = row;
  sheetOpen.value = true;
}

function confirmDelete() {
  const row = deleting.value;
  sheetOpen.value = false;
  if (row) {
    void removeRow(row);
  }
}

/** 行を画面から外す。消えた行のボタンの代わりに、同じ位置(最後なら1つ上)の行の削除のボタンへフォーカスを移す。 */
async function removeRow(row: Row) {
  const index = rows.value.indexOf(row);
  rows.value = rows.value.filter((other) => other !== row);
  announcement.value = `${row.name.trim()}を消しました。保存すると反映されます。`;
  await nextTick();
  const next = rows.value[Math.min(index, rows.value.length - 1)];
  if (next) {
    document.getElementById(`delete-${next.key}`)?.focus();
  }
}

function move(from: number, to: number) {
  const next = [...rows.value];
  const [row] = next.splice(from, 1);
  if (!row || from === to) {
    return;
  }
  next.splice(to, 0, row);
  rows.value = next;
  announcement.value = `${row.name.trim()}を${to + 1}番目に移しました。`;
}

/** 上へ・下へのボタン。端に着いて押した側のボタンが止まったら、反対側のボタンにフォーカスを移す。 */
async function moveBy(index: number, delta: -1 | 1) {
  const row = rows.value[index];
  if (!row) {
    return;
  }
  move(index, index + delta);
  await nextTick();
  const to = index + delta;
  const atEnd = delta < 0 ? to === 0 : to === rows.value.length - 1;
  if (atEnd) {
    document.getElementById(`${delta < 0 ? "down" : "up"}-${row.key}`)?.focus();
  }
}

// ドラッグはつまみの pointerdown から始め、window で指を追う。行を動かすと Vue が要素を付け直し、
// 要素に付けたポインターのキャプチャが外れるため。つまみは touch-action: none で、スクロールにしない。
const list = useTemplateRef<HTMLUListElement>("list");
const draggingKey = ref<string | null>(null);

function startDrag(event: PointerEvent, key: string) {
  if (event.button !== 0) {
    return;
  }
  event.preventDefault();
  draggingKey.value = key;
  window.addEventListener("pointermove", dragTo);
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
}

/** 指より上に中心がある、ほかの行の数が、ドラッグしている行の行き先になる。 */
function dragTo(event: PointerEvent) {
  const from = rows.value.findIndex((row) => row.key === draggingKey.value);
  if (from < 0 || !list.value) {
    return;
  }
  const items = Array.from(list.value.querySelectorAll<HTMLElement>(":scope > li"));
  const to = items.filter((item, index) => {
    const { top, height } = item.getBoundingClientRect();
    return index !== from && top + height / 2 < event.clientY;
  }).length;
  if (to !== from) {
    move(from, to);
  }
}

function endDrag() {
  draggingKey.value = null;
  window.removeEventListener("pointermove", dragTo);
  window.removeEventListener("pointerup", endDrag);
  window.removeEventListener("pointercancel", endDrag);
}

onBeforeUnmount(endDrag);

function addStore() {
  if (full.value) {
    draftError.value = `お店は${MAX_STORES}つまでです。`;
    return;
  }
  draftError.value = nameError(draft.value);
  if (draftError.value) {
    return;
  }
  lastNewKey += 1;
  rows.value = [
    ...rows.value,
    { key: `new-${lastNewKey}`, name: draft.value.trim(), kind: draftKind.value, visible: true },
  ];
  draft.value = "";
  draftKind.value = null;
}

/** 保存できなければ、サーバーの文言(同時の変更)か、決まった文言を返す。 */
async function requestSave(): Promise<{ stores: Array<SavedStore> } | { message: string }> {
  try {
    return await fetch("/api/g/[groupId]/stores", {
      method: "PUT",
      params,
      body: {
        stores: rows.value.map(({ id, name, kind, visible }) =>
          id ? { id, name, kind, visible } : { name, kind, visible },
        ),
        deletedIds: savedStores.value
          .filter((store) => !rows.value.some((row) => row.id === store.id))
          .map((store) => store.id),
      },
    });
  } catch (error) {
    const message: unknown = error instanceof FetchError ? error.data?.message : undefined;
    return {
      message:
        typeof message === "string"
          ? message
          : "お店を保存できませんでした。もう一度お試しください。",
    };
  }
}

async function save() {
  checkedKeys.value = new Set(rows.value.map((row) => row.key));
  const invalid = rows.value.find((row) => nameError(row.name, row.key));
  if (invalid) {
    document.getElementById(`name-${invalid.key}`)?.focus();
    return;
  }
  if (saving.value) {
    return;
  }
  saving.value = true;
  saveError.value = "";
  const result = await requestSave();
  saving.value = false;
  if ("message" in result) {
    saveError.value = result.message;
    return;
  }
  rows.value = toRows(result.stores);
  savedStores.value = result.stores;
  saved.value = snapshot(rows.value);
  checkedKeys.value = new Set();
  showToast("お店を保存しました");
}

const arrowClass =
  "inline-flex size-touch items-center justify-center rounded-full text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:text-disabled";
</script>

<!-- C5 / E5。並べ替え・名前・表示・追加・削除は画面の中で変え、「保存する」でまとめて送る(キャンバスと同じ)。 -->
<template>
  <AppHeader band="navy" band-title="STORES" :title="title" :back="back">
    <p class="text-body">
      リストはここの順番で並びます。品目の振り分けも、表示中のお店の中からAIが選びます。
    </p>
  </AppHeader>

  <main
    class="flex flex-col gap-8 px-4 py-8 **:scroll-mb-[calc(var(--spacing-button)+var(--spacing)*9+var(--spacing-touch)+var(--spacing-safe-bottom))] lg:max-w-3xl lg:px-8 lg:**:scroll-mb-[calc(var(--spacing-button)+var(--spacing)*10)]"
  >
    <section aria-labelledby="stores-title" class="flex flex-col gap-3">
      <div class="flex items-baseline justify-between">
        <h2 id="stores-title" class="text-heading">お店</h2>
        <span class="text-label-en">{{ rows.length }} / {{ MAX_STORES }}</span>
      </div>

      <ul ref="list" class="rounded-card bg-surface px-3">
        <li
          v-for="(row, index) in rows"
          :key="row.key"
          :class="{ 'bg-cream': draggingKey === row.key }"
          class="flex flex-col border-b border-line py-1 last:border-b-0"
        >
          <div class="flex items-center gap-1">
            <span
              aria-hidden="true"
              class="inline-flex size-touch shrink-0 cursor-grab touch-none items-center justify-center text-ink-muted select-none active:cursor-grabbing"
              @pointerdown="startDrag($event, row.key)"
            >
              <AppIcon name="grip" :size="20" />
            </span>
            <div class="flex shrink-0 flex-col">
              <button
                :id="`up-${row.key}`"
                type="button"
                :disabled="index === 0"
                :aria-label="`${row.name}を上へ`"
                :class="arrowClass"
                @click="moveBy(index, -1)"
              >
                <AppIcon name="chevron-up" :size="16" />
              </button>
              <button
                :id="`down-${row.key}`"
                type="button"
                :disabled="index === rows.length - 1"
                :aria-label="`${row.name}を下へ`"
                :class="arrowClass"
                @click="moveBy(index, 1)"
              >
                <AppIcon name="chevron-down" :size="16" />
              </button>
            </div>
            <!-- 名前は押すと直せる。点線の下線と鉛筆のボタンをいつも出し、ホバーに頼らずに伝える。
                 隠した span に同じ名前を入れて欄の幅を名前に合わせ、鉛筆を名前のすぐ後ろに置く。
                 欄の既定の幅(size)が列を広げないよう、size は 1 にする。 -->
            <div class="flex min-w-0 flex-1 flex-col items-start justify-center">
              <!-- 種類は、リストの見出しと同じ英字で名前の上に出す(SUPERMARKET オアシス)。
                   選ぶのは端末の選択の UI に任せ、透明な select を英字に重ねる。押せる高さは上へ広げて 44px にする。 -->
              <label
                class="relative -ml-1 inline-flex h-6 items-center gap-1 rounded-pill px-1 text-ink-muted has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
              >
                <span v-if="row.kind" aria-hidden="true" class="text-label-en">
                  {{ STORE_KIND_EN[row.kind] }}
                </span>
                <span v-else aria-hidden="true" class="text-caption">種類を選ぶ</span>
                <AppIcon name="chevron-down" :size="16" />
                <select
                  v-model="row.kind"
                  :aria-label="`${row.name}の種類`"
                  class="absolute inset-x-0 -top-5 bottom-0 cursor-pointer appearance-none opacity-0"
                >
                  <option v-for="option in KIND_OPTIONS" :key="option.label" :value="option.kind">
                    {{ option.label }}
                  </option>
                </select>
              </label>
              <div class="flex max-w-full min-w-0 items-center">
                <label class="grid h-touch min-w-0 cursor-text items-center">
                  <span class="sr-only">お店の名前</span>
                  <span
                    aria-hidden="true"
                    class="invisible col-start-1 row-start-1 overflow-hidden pr-1 text-item whitespace-pre"
                    >{{ row.name || " " }}</span
                  >
                  <input
                    :id="`name-${row.key}`"
                    :value="row.name"
                    type="text"
                    size="1"
                    maxlength="12"
                    autocomplete="off"
                    :aria-invalid="rowError(row) ? 'true' : undefined"
                    :aria-describedby="rowError(row) ? `name-error-${row.key}` : undefined"
                    :class="row.visible ? 'text-ink' : 'text-ink-muted'"
                    class="col-start-1 row-start-1 h-8 w-full min-w-0 border-b border-dashed border-ink-muted bg-transparent text-item focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    @blur="checkRow(row.key)"
                    @input="onNameInput(row, $event)"
                  />
                </label>
                <!-- 左の 8px は名前の欄と重なるが、どちらを押しても名前の欄に入るので困らない。 -->
                <button
                  type="button"
                  :aria-label="`${row.name}の名前を変える`"
                  class="-ml-2 inline-flex size-touch shrink-0 items-center justify-center rounded-full text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  @click="editName(row.key)"
                >
                  <AppIcon name="pencil" :size="16" />
                </button>
              </div>
            </div>
            <!-- スマホでは表示と削除を縦に重ね、行の幅を名前に残す。上へ・下へと同じ高さに収まる。 -->
            <div class="flex shrink-0 flex-col lg:flex-row lg:items-center">
              <button
                type="button"
                role="switch"
                :aria-checked="row.visible"
                :aria-label="`${row.name}をリストに表示する`"
                class="inline-flex h-touch w-13 shrink-0 items-center justify-center rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                @click="toggleVisible(row)"
              >
                <!-- 表示中は ink の地に白いつまみが右、非表示は ink の枠だけでつまみが左。色だけで状態を伝えない。 -->
                <span
                  :class="row.visible ? 'bg-ink' : 'bg-surface'"
                  class="relative h-6.5 w-11 rounded-pill border-control border-ink transition-colors duration-150"
                >
                  <span
                    :class="row.visible ? 'translate-x-4.5 bg-surface' : 'translate-x-0 bg-ink'"
                    class="absolute top-0.5 left-0.5 size-4.5 rounded-full transition-transform duration-150"
                  />
                </span>
              </button>
              <button
                :id="`delete-${row.key}`"
                type="button"
                :aria-label="`${row.name}を削除`"
                class="inline-flex size-touch items-center justify-center self-center rounded-full text-ink-muted hover:text-error focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                @click="askDelete(row)"
              >
                <AppIcon name="trash" :size="20" />
              </button>
            </div>
          </div>
          <p
            v-if="rowError(row)"
            :id="`name-error-${row.key}`"
            role="alert"
            class="px-2 pb-2 text-body text-error"
          >
            {{ rowError(row) }}
          </p>
        </li>
      </ul>
      <p v-if="visibleError" role="alert" class="text-body text-error">{{ visibleError }}</p>
      <p class="text-caption text-ink-muted">
        非表示にしたお店と消したお店の品目は、リストの「{{
          OTHER_STORE_NAME
        }}」に出ます。名前はタップして直せます。種類を選ぶと、リストの見出しに英字(SUPERMARKET
        など)が出ます。
      </p>
      <p role="status" class="sr-only">{{ announcement }}</p>
    </section>

    <form novalidate class="flex flex-col gap-2" @submit.prevent="addStore">
      <label for="new-store" class="flex items-baseline gap-2">
        <span class="text-label-en">ADD STORE</span>
        <span class="text-caption text-ink-muted">お店を追加</span>
      </label>
      <div class="flex items-center gap-2">
        <input
          id="new-store"
          v-model="draft"
          type="text"
          maxlength="12"
          autocomplete="off"
          placeholder="例: コストコ、八百屋"
          :disabled="full"
          :aria-invalid="draftError ? 'true' : undefined"
          :aria-describedby="draftError ? 'new-store-error' : undefined"
          class="min-w-0 flex-1"
          :class="TEXT_FIELD_CLASS"
          @input="draftError = ''"
        />
        <AppButton variant="secondary" type="submit" label="追加" :disabled="full" />
      </div>
      <div role="radiogroup" aria-label="追加するお店の種類" class="flex flex-wrap gap-2">
        <button
          v-for="option in KIND_OPTIONS"
          :key="option.label"
          type="button"
          role="radio"
          :aria-checked="draftKind === option.kind"
          :disabled="full"
          :class="
            draftKind === option.kind
              ? 'border-ink bg-ink text-ink-inverse'
              : 'border-ink bg-transparent text-ink'
          "
          class="min-h-touch rounded-pill border-control px-3 text-caption focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:border-disabled disabled:text-ink-muted"
          @click="draftKind = option.kind"
        >
          {{ option.label }}
        </button>
      </div>
      <p v-if="draftError" id="new-store-error" role="alert" class="text-body text-error">
        {{ draftError }}
      </p>
      <p v-else-if="full" class="text-caption text-ink-muted">お店は{{ MAX_STORES }}つまでです。</p>
    </form>

    <!-- 料理・食材の「リストに追加」と同じく、SP はタブバーの上端に、PC は画面の下端に貼り付ける。 -->
    <div
      data-above-tabbar
      class="sticky bottom-[calc(var(--spacing)*3+var(--spacing-touch)+var(--spacing-safe-bottom))] z-10 flex flex-col gap-2 bg-cream py-3 lg:bottom-0 lg:pt-4 lg:pb-6"
    >
      <AppButton
        variant="primary"
        :label="dirty ? '保存する' : '保存済み'"
        busy-label="保存しています…"
        :busy="saving"
        :disabled="!dirty"
        @click="save"
      />
      <p v-if="saveError" role="alert" class="text-body text-error">{{ saveError }}</p>
    </div>
  </main>

  <AppBottomSheet v-model:open="sheetOpen" title-en="DELETE" title="お店を削除しますか?">
    <p class="text-body">
      「{{ deleting?.name.trim() }}」の品目は、リストの「{{
        OTHER_STORE_NAME
      }}」に移ります。「保存する」を押すと削除されます。
    </p>
    <AppButton variant="danger" label="削除する" @click="confirmDelete" />
    <!-- 戻せない操作の確かめは、押し間違えないよう「キャンセル」にフォーカスを置いて開く(screen-rules §9)。 -->
    <AppButton variant="secondary" label="キャンセル" autofocus @click="sheetOpen = false" />
  </AppBottomSheet>
</template>
