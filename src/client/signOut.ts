import { useRouter } from "@void/vue";
import { ref } from "vue";
import { authClient } from "./auth";
import { forgetPages } from "./navCache";
import { forgetThisDevice } from "./push";
import { showErrorToast } from "./toast";

/**
 * ログアウト(F-1.5)。セッションを消してからログインの画面へ送る(mvp-design §4.1)。
 * PC はサイドバー、スマホはメンバーの画面(C4)に置く。
 */
export function useSignOut() {
  const router = useRouter();
  const signingOut = ref(false);

  async function signOut() {
    signingOut.value = true;
    // この端末の通知の宛先を消す。セッションがあるうちに消す(消すのは本人の行だけ、push.ts)。
    // 消せなくてもログアウトは止めない。次にログインした人の端末では、通知の設定の画面が宛先を付け替える。
    await forgetThisDevice().catch(() => undefined);
    const { error } = await authClient.signOut();
    if (error) {
      signingOut.value = false;
      showErrorToast("ログアウトできませんでした。もう一度お試しください");
      return;
    }
    // 先読みした前の人の画面を、次にログインした人に見せない。
    forgetPages();
    await router.visit("/login");
  }

  return { signingOut, signOut };
}
