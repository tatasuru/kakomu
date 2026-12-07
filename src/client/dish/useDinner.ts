import { useRouter } from "@void/vue";
import type { DropDinnerRequest } from "../../shared/dinner";
import type { DishRequest } from "../../shared/dish";
import { nameKey } from "../../shared/normalize";
import { reportGroupError } from "../groupErrors";
import { fetch } from "../navCache";
import { showErrorToast, showToast } from "../toast";

/** 今日の夕飯を決める・聞く・やめる操作(docs/specs/dinner.md)。終わったら画面を読み直し、今の状態にそろえる。 */
export function useDinner(groupId: string) {
  const router = useRouter();
  // 保存は済んでいるので、読み直せなくても失敗とは伝えない。
  const refresh = () => router.refresh({ viewTransition: false }).catch(() => undefined);

  async function decide({ dishName, servings }: DishRequest) {
    try {
      const current = await fetch("/api/g/[groupId]/dinner", {
        method: "POST",
        params: { groupId },
        body: { dishName, servings },
      });
      if (current.dishKey !== nameKey(dishName)) {
        showErrorToast(`今日の夕飯は${current.dishName}に決まっています`);
      }
      await refresh();
    } catch (error) {
      await reportGroupError(error, router, "今日の夕飯を決められませんでした");
    }
  }

  /** 家族に聞く。見えている候補を送る。 */
  async function ask(dishes: ReadonlyArray<DishRequest>) {
    try {
      const { asked } = await fetch("/api/g/[groupId]/dinner/ask", {
        method: "POST",
        params: { groupId },
        body: { dishes: dishes.map(({ dishName, servings }) => ({ dishName, servings })) },
      });
      await refresh();
      if (asked) {
        showToast("家族に聞きました");
      } else {
        showErrorToast("もう聞いているか、夕飯が決まっています");
      }
    } catch (error) {
      await reportGroupError(error, router, "家族に聞けませんでした");
    }
  }

  /** 聞かれた夕飯に「食べたい」と答える。 */
  async function vote(dishKey: string) {
    try {
      const { voted } = await fetch("/api/g/[groupId]/dinner/vote", {
        method: "POST",
        params: { groupId },
        body: { dishKey },
      });
      await refresh();
      if (!voted) {
        showErrorToast("今日の夕飯は、もう決まっています");
      }
    } catch (error) {
      await reportGroupError(error, router, "伝えられませんでした");
    }
  }

  async function drop(
    { dishName, dishKey }: { dishName: string; dishKey: string },
    items: DropDinnerRequest["items"],
  ) {
    try {
      const { dropped, removed } = await fetch("/api/g/[groupId]/dinner/drop", {
        method: "POST",
        params: { groupId },
        body: { dishKey, items },
      });
      await refresh();
      if (!dropped) {
        showErrorToast("今日の夕飯は、もう変わっています");
        return;
      }
      showToast(
        removed > 0
          ? `「${dishName}」の材料を${removed}品リストから消しました`
          : `「${dishName}」を今日の夕飯から外しました`,
      );
    } catch (error) {
      await reportGroupError(error, router, "今日の夕飯を変えられませんでした");
    }
  }

  return { decide, ask, vote, drop };
}
