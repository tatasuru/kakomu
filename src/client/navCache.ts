import type { useRouter } from "@void/vue";
import { fetch as voidFetch } from "void/client";

/** ここで使うのは、キャッシュを捨てる口だけ。 */
type Router = Pick<ReturnType<typeof useRouter>, "flushAll">;

/**
 * 先読みしたページのデータ(Void の router のキャッシュ)を、データを変えたら捨てるための入口。
 * Void は自分の form や action の後には捨てるが、このアプリの変更は routes/api への fetch なので、ここで捨てる。
 * 捨てないと、品目を買った直後に履歴へ移ったとき、買う前のデータが出る。
 */
let router: Router | null = null;
const listeners = new Set<() => void>();

/** ルートのレイアウトが、ブラウザの router を渡す。SSR では呼ばない。 */
export function registerNavRouter(next: Router) {
  router = next;
}

/** 先読みしたページを全部捨てる。捨てた後に先読みし直したい画面(タブ)は onPagesForgotten で知る。 */
export function forgetPages() {
  router?.flushAll();
  listeners.forEach((listener) => listener());
}

export function onPagesForgotten(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * void/client の fetch と同じ形で、GET 以外(データを変える要求)の後に先読みを捨てる。
 * 失敗した要求もサーバーの状態を変えていることがあるので、成功・失敗を問わず捨てる。
 */
async function fetchThenForget(...args: Parameters<typeof voidFetch>) {
  const method = (args[1] as { method?: string } | undefined)?.method ?? "GET";
  try {
    return await voidFetch(...args);
  } finally {
    if (method.toUpperCase() !== "GET") {
      forgetPages();
    }
  }
}

// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 引数も戻り値も void/client の fetch をそのまま通すだけ
export const fetch = fetchThenForget as typeof voidFetch;
