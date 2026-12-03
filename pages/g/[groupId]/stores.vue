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
import { useDragReorder } from "../../../src/client/dragReorder";
import { TEXT_FIELD_CLASS } from "../../../src/client/formStyles";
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
const KIND_OPTIONS: ReadonlyArray<StoreKind | null> = [null, ...STORE_KINDS];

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

/**
 * 行の「…」から開くシート(メンバーの画面と同じ形)。menu は種類・名前・並び・削除、rename は名前の入力、
 * delete は保存済みの行を消す前の確かめ。
 */
type SheetView = "menu" | "rename" | "delete";
const sheet = ref<{ view: SheetView; key: string } | null>(null);
const sheetOpen = ref(false);
const sheetRow = computed(() => rows.value.find((row) => row.key === sheet.value?.key) ?? null);
const sheetIndex = computed(() => (sheetRow.value ? rows.value.indexOf(sheetRow.value) : -1));
const renameDraft = ref("");
const renameError = ref("");

const kindLabel = (kind: StoreKind | null) => (kind ? STORE_KIND_NAMES[kind] : "種類なし");

function openMenu(row: Row) {
  sheet.value = { view: "menu", key: row.key };
  sheetOpen.value = true;
}

function openRename() {
  if (!sheet.value || !sheetRow.value) {
    return;
  }
  renameDraft.value = sheetRow.value.name;
  renameError.value = "";
  sheet.value = { ...sheet.value, view: "rename" };
}

function applyRename() {
  const row = sheetRow.value;
  if (!row || !sheet.value) {
    return;
  }
  renameError.value = nameError(renameDraft.value, row.key);
  if (renameError.value) {
    return;
  }
  row.name = renameDraft.value.trim();
  checkedKeys.value.delete(row.key);
  sheet.value = { ...sheet.value, view: "menu" };
}

/** 保存済みの行は、品目が「その他」に移ることを確かめる。足したばかりの行は品目が無いので、すぐ消す。 */
function askDelete() {
  const row = sheetRow.value;
  if (!row || !sheet.value || !keepsVisible(row)) {
    sheetOpen.value = false;
    return;
  }
  if (row.id === undefined) {
    sheetOpen.value = false;
    void removeRow(row);
    return;
  }
  sheet.value = { ...sheet.value, view: "delete" };
}

function confirmDelete() {
  const row = sheetRow.value;
  sheetOpen.value = false;
  if (row) {
    void removeRow(row);
  }
}

/** シートを閉じたら、その行の「…」へフォーカスを戻す。行を消したときは removeRow が移す。 */
function sheetReturnFocus(): HTMLElement | null {
  const key = sheet.value?.key;
  return key ? document.getElementById(`more-${key}`) : null;
}

/** 行を画面から外す。消えた行の「…」の代わりに、同じ位置(最後なら1つ上)の行の「…」へフォーカスを移す。 */
async function removeRow(row: Row) {
  const index = rows.value.indexOf(row);
  rows.value = rows.value.filter((other) => other !== row);
  announcement.value = `${row.name.trim()}を消しました。保存すると反映されます。`;
  await nextTick();
  const next = rows.value[Math.min(index, rows.value.length - 1)];
  if (next) {
    document.getElementById(`more-${next.key}`)?.focus();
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

/** シートの上へ・下へ。端に着いて押した側のボタンが止まったら、反対側のボタンにフォーカスを移す。 */
async function moveBy(delta: -1 | 1) {
  const index = sheetIndex.value;
  if (index < 0) {
    return;
  }
  const to = index + delta;
  move(index, to);
  await nextTick();
  const atEnd = delta < 0 ? to === 0 : to === rows.value.length - 1;
  if (atEnd) {
    document.getElementById(delta < 0 ? "sheet-down" : "sheet-up")?.focus();
  }
}

const list = useTemplateRef<HTMLUListElement>("list");
const { draggingKey, startDrag } = useDragReorder(
  list,
  (key) => rows.value.findIndex((row) => row.key === key),
  move,
);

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
    { key: `new-${lastNewKey}`, name: draft.value.trim(), kind: null, visible: true },
  ];
  draft.value = "";
  // 足したら、種類を選べるようにその行のシートを開く。
  const added = rows.value.at(-1);
  if (added) {
    openMenu(added);
  }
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
    openMenu(invalid);
    openRename();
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
          v-for="row in rows"
          :key="row.key"
          :class="{ 'bg-cream': draggingKey === row.key }"
          class="flex flex-col border-b border-line last:border-b-0"
        >
          <div class="flex min-h-row items-center gap-1">
            <span
              aria-hidden="true"
              class="inline-flex size-touch shrink-0 cursor-grab touch-none items-center justify-center text-ink-muted select-none active:cursor-grabbing"
              @pointerdown="startDrag($event, row.key)"
            >
              <AppIcon name="grip" :size="20" />
            </span>
            <span class="flex min-w-0 flex-1 flex-col py-2">
              <span
                :class="row.visible ? 'text-ink' : 'text-ink-muted'"
                class="text-item break-words"
              >
                {{ row.name }}
              </span>
              <span class="text-caption text-ink-muted">
                {{ kindLabel(row.kind) }}{{ row.visible ? "" : "・非表示" }}
              </span>
            </span>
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
            <!-- 種類・名前・並び・削除は「…」のシートにまとめる(メンバーの画面と同じ形)。 -->
            <button
              :id="`more-${row.key}`"
              type="button"
              aria-haspopup="dialog"
              :aria-label="`${row.name}の操作`"
              class="inline-flex size-touch shrink-0 items-center justify-center rounded-full border-control border-ink bg-surface text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              @click="openMenu(row)"
            >
              <AppIcon name="more" :size="20" />
            </button>
          </div>
          <p v-if="rowError(row)" role="alert" class="px-2 pb-2 text-body text-error">
            {{ rowError(row) }}
          </p>
        </li>
      </ul>
      <p v-if="visibleError" role="alert" class="text-body text-error">{{ visibleError }}</p>
      <p class="text-caption text-ink-muted">
        非表示にしたお店と消したお店の品目は、リストの「{{
          OTHER_STORE_NAME
        }}」に出ます。名前・種類・並びは「…」から変えられます。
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

  <AppBottomSheet
    v-model:open="sheetOpen"
    :view="sheet?.view"
    :return-focus="sheetReturnFocus"
    :title-en="sheet?.view === 'delete' ? 'DELETE' : 'STORE'"
    :title="sheet?.view === 'delete' ? 'お店を削除しますか?' : (sheetRow?.name ?? '')"
  >
    <template v-if="sheet?.view === 'menu' && sheetRow">
      <div class="flex flex-col gap-2">
        <span id="kind-title" class="text-title">種類</span>
        <div role="radiogroup" aria-labelledby="kind-title" class="flex flex-wrap gap-2">
          <button
            v-for="kind in KIND_OPTIONS"
            :key="kind ?? 'none'"
            type="button"
            role="radio"
            :aria-checked="sheetRow.kind === kind"
            :class="
              sheetRow.kind === kind
                ? 'border-ink bg-ink text-ink-inverse'
                : 'border-ink bg-transparent text-ink'
            "
            class="min-h-touch rounded-pill border-control px-4 text-title focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            @click="sheetRow.kind = kind"
          >
            {{ kindLabel(kind) }}
          </button>
        </div>
        <p class="text-caption text-ink-muted">
          種類は、リストの見出しになります(スーパー → SUPERMARKET)。
        </p>
      </div>
      <AppButton variant="secondary" label="名前を変える" @click="openRename" />
      <div class="flex gap-2">
        <AppButton
          id="sheet-up"
          variant="secondary"
          label="上へ"
          class="flex-1"
          :disabled="sheetIndex <= 0"
          @click="moveBy(-1)"
        />
        <AppButton
          id="sheet-down"
          variant="secondary"
          label="下へ"
          class="flex-1"
          :disabled="sheetIndex >= rows.length - 1"
          @click="moveBy(1)"
        />
      </div>
      <AppButton variant="danger" label="削除する" @click="askDelete" />
      <AppButton variant="primary" label="閉じる" @click="sheetOpen = false" />
    </template>
    <form
      v-else-if="sheet?.view === 'rename' && sheetRow"
      novalidate
      class="flex flex-col gap-3"
      @submit.prevent="applyRename"
    >
      <label for="rename-store" class="text-caption text-ink-muted">お店の名前(12文字まで)</label>
      <input
        id="rename-store"
        v-model="renameDraft"
        type="text"
        maxlength="12"
        autocomplete="off"
        autofocus
        :aria-invalid="renameError ? 'true' : undefined"
        :aria-describedby="renameError ? 'rename-error' : undefined"
        :class="TEXT_FIELD_CLASS"
        @input="renameError = ''"
      />
      <p v-if="renameError" id="rename-error" role="alert" class="text-body text-error">
        {{ renameError }}
      </p>
      <AppButton variant="primary" type="submit" label="決定" />
      <AppButton
        variant="secondary"
        label="戻る"
        @click="sheet = { view: 'menu', key: sheetRow.key }"
      />
    </form>
    <template v-else-if="sheet?.view === 'delete' && sheetRow">
      <p class="text-body">
        「{{ sheetRow.name.trim() }}」の品目は、リストの「{{
          OTHER_STORE_NAME
        }}」に移ります。「保存する」を押すと削除されます。
      </p>
      <AppButton variant="danger" label="削除する" @click="confirmDelete" />
      <!-- 戻せない操作の確かめは、押し間違えないよう「キャンセル」にフォーカスを置いて開く(screen-rules §9)。 -->
      <AppButton variant="secondary" label="キャンセル" autofocus @click="sheetOpen = false" />
    </template>
  </AppBottomSheet>
</template>
