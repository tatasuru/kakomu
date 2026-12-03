import { APICallError } from "ai";
import type { LanguageModel } from "ai";
import { onTestFinished, vi } from "vite-plus/test";

/**
 * テスト専用。src/server/ai/client.ts の差し替え(setup.ts)。既定は null で、AI を使わない形になる。
 * AI を試すテストは useAiModel で MockLanguageModelV4 を渡す。テストごとに setup.ts が null に戻す。
 */
let current: LanguageModel | null = null;

export function useAiModel(model: LanguageModel | null): void {
  current = model;
}

export function claudeModel(_modelId: string): LanguageModel | null {
  return current;
}

/** Anthropic が混んでいるときの API のエラー。 */
export function apiError(): APICallError {
  return new APICallError({
    message: "Overloaded",
    url: "https://api.anthropic.com/v1/messages",
    requestBodyValues: {},
    statusCode: 529,
  });
}

/**
 * AbortSignal.timeout を10ミリ秒にし、頼まれた長さを返す配列に残す。テストが終わると元に戻す。
 * rejectOnAbort と組み合わせて、時間切れで打ち切る場合を試す。
 */
export function shortenTimeouts(): Array<number> {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const requested: Array<number> = [];
  const spy = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    requested.push(ms);
    return timeout(10);
  });
  onTestFinished(() => spy.mockRestore());
  return requested;
}

/** 返事をせず、打ち切られたら API のエラーで終わるモデルの呼び出し。 */
export function rejectOnAbort({ abortSignal }: { abortSignal?: AbortSignal }): Promise<never> {
  return new Promise((_, reject) => {
    abortSignal?.addEventListener("abort", () => reject(apiError()));
  });
}
