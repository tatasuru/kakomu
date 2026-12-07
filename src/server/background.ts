import type { CloudContext } from "void";
import { logger } from "void/log";

/**
 * 応答を返した後も、task を最後まで動かす(Workers では応答の後30秒まで)。
 * 応答はもう返しているので、失敗はログに書くだけにする。
 */
export function keepRunning(c: CloudContext, task: Promise<unknown>): void {
  const settled = task.catch((error: unknown) => {
    logger.warn("応答の後の処理に失敗した", {
      error: error instanceof Error ? error.name : typeof error,
    });
  });
  try {
    c.executionCtx.waitUntil(settled);
  } catch {
    // Workers の外(Node で動かす開発サーバー)には executionCtx が無い。そこではプロセスが動いている間、そのまま動く。
  }
}
