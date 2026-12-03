import type { LanguageModel } from "ai";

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
