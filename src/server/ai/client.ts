import { createAnthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";
import { env } from "void/env";

/**
 * Claude のモデル。ANTHROPIC_API_KEY が無ければ null を返し、呼ぶ側は AI を使わない(設計 §8.5)。
 * テストでは src/server/testing/setup.ts がこのモジュールを差し替えるので、本物の API は呼ばれない。
 */
export function claudeModel(modelId: string): LanguageModel | null {
  if (!env.ANTHROPIC_API_KEY) {
    return null;
  }
  return createAnthropic({ apiKey: env.ANTHROPIC_API_KEY })(modelId);
}
