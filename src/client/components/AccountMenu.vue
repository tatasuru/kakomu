<script setup lang="ts">
import { Link } from "@void/vue";
import { routeUrl } from "void/routes";
import { computed, onBeforeUnmount, useId, useTemplateRef } from "vue";
import type { MyGroup } from "../../shared/myGroups";
import { DROPDOWN_GAP_PX, DROPDOWN_MOTION_CLASS } from "../dropdownStyles";
import { focusInitial, focusLost } from "../focus";
import DangoAvatar from "./DangoAvatar.vue";
import NavIcon from "./NavIcon.vue";
import NewsBadge from "./NewsBadge.vue";

// 帯の右上の自分のアバターと、押すと下に開くメニュー(自分の情報・おしらせ・グループの設定)。スマホも PC も同じ形。
// popovertarget で開くので、もう一度押す・Esc・外側を押す、のどれでも閉じる。
defineOptions({ inheritAttrs: false });
const props = defineProps<{ group: MyGroup }>();

const menuId = useId();
const button = useTemplateRef<HTMLElement>("button");
const menu = useTemplateRef<HTMLElement>("menu");
// 縮んだ帯での位置を決めるため、AppHeader がアバターの寸法を測る。
defineExpose({ button });

const hrefs = computed(() => {
  const params = { groupId: props.group.id };
  return {
    me: routeUrl("/g/[groupId]/me", { params }),
    news: routeUrl("/g/[groupId]/news", { params }),
    members: routeUrl("/g/[groupId]/members", { params }),
  };
});

function close() {
  menu.value?.hidePopover();
}

// popover は最上位の層に出るので、開く直前にアバターの位置を測り、右端をそろえて真下に置く。
function place(event: Event) {
  const rect = button.value?.getBoundingClientRect();
  if ((event as ToggleEvent).newState === "open" && rect && menu.value) {
    menu.value.style.top = `${rect.bottom + DROPDOWN_GAP_PX}px`;
    menu.value.style.right = `${document.documentElement.clientWidth - rect.right}px`;
  }
}

// スクロールするとアバターは帯と一緒に動き、開いた位置のメニューとずれるので閉じる。
function onToggle(event: Event) {
  const el = menu.value;
  if (!el) {
    return;
  }
  if ((event as ToggleEvent).newState === "open") {
    focusInitial(el);
    window.addEventListener("scroll", close, { passive: true, once: true });
    return;
  }
  window.removeEventListener("scroll", close);
  if (focusLost(el)) {
    button.value?.focus({ preventScroll: true });
  }
}

onBeforeUnmount(() => window.removeEventListener("scroll", close));

const ROW_CLASS =
  "group flex min-h-input items-center gap-3 rounded-card px-3 text-title text-ink hover:bg-cream focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink data-void-active:bg-cream";
</script>

<template>
  <button
    ref="button"
    v-bind="$attrs"
    type="button"
    :popovertarget="menuId"
    aria-label="自分のメニュー"
  >
    <DangoAvatar :avatar="group.myAvatar" />
  </button>
  <!-- 帯は押下を受けない(pointer-events-none)ので、メニューで受けるように戻す。 -->
  <nav
    :id="menuId"
    ref="menu"
    popover="auto"
    aria-label="自分のメニュー"
    :class="DROPDOWN_MOTION_CLASS"
    class="pointer-events-auto fixed inset-auto m-0 w-60 rounded-card border-control border-ink bg-surface p-2 text-ink"
    @beforetoggle="place"
    @toggle="onToggle"
  >
    <ul class="flex flex-col gap-1">
      <li>
        <Link :href="hrefs.me" :class="ROW_CLASS" @click="close">
          <span class="inline-flex size-8 items-center justify-center">
            <DangoAvatar :avatar="group.myAvatar" />
          </span>
          自分の情報
        </Link>
      </li>
      <li>
        <Link :href="hrefs.news" :class="ROW_CLASS" @click="close">
          <span class="inline-flex size-8 items-center justify-center">
            <NavIcon name="news" />
          </span>
          おしらせ
          <NewsBadge class="ml-auto" />
        </Link>
      </li>
      <li>
        <Link :href="hrefs.members" :class="ROW_CLASS" @click="close">
          <span class="inline-flex size-8 items-center justify-center">
            <NavIcon name="members" />
          </span>
          グループの設定
        </Link>
      </li>
    </ul>
  </nav>
</template>
