import { env } from "void/env";
import { logger } from "void/log";

/** Resend の応答を待つ上限。過ぎたら送れなかったことにする。 */
const RESEND_TIMEOUT_MS = 10_000;

/**
 * ログインのコードをメールで送る。送れたら true を返す。
 * EMAIL_MODE が log のときだけ、送らずにコードをサーバーのログに出す。resend のときは、コードをログに出さない。
 */
export async function sendLoginCodeEmail(to: string, code: string): Promise<boolean> {
  if (env.EMAIL_MODE === "log") {
    logger.info("email: ログインのコード(EMAIL_MODE=log)", { to, code });
    return true;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        // User-Agent が無いと Resend が 403(error code 1010)を返すことがある(Resend のドキュメント「Custom Headers」)。
        "User-Agent": "kakomu",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [to],
        subject: "KAKOMU のログインコード",
        text: `ログインのコードは ${code} です。10分で使えなくなります。\n\n心当たりがなければ、このメールは捨ててください。`,
      }),
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    if (res.ok) {
      return true;
    }
    // 応答の本文は出さない。宛先や本文が入っているおそれがあるため。
    logger.error("email: Resend がエラーを返した", { status: res.status });
    return false;
  } catch (error) {
    // エラーの文言は出さない。fetch の失敗の文言に URL や本文が入ることがあるため。
    logger.error("email: Resend に届かなかった", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return false;
  }
}
