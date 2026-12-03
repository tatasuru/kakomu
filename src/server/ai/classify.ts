import type { AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { APICallError, Output, generateText } from "ai";
import { env } from "void/env";
import { logger } from "void/log";
import { z } from "zod";
import type { Placement } from "../../shared/placement";
import { QUANTITY_MAX, UNITS } from "../../shared/units";
import { claudeModel } from "./client";
import { claimClassify, releaseClassify } from "./usage";

/** 振り分けのモデル(設計 §8.1)。 */
export const CLASSIFY_MODEL_ID = "claude-haiku-5-5";

/** これを過ぎたら打ち切って「その他」にする(設計 §6.5)。 */
export const CLASSIFY_TIMEOUT_MS = 8000;

/** どの売り場にも合わないときに AI が選ぶ名前。グループの売り場にはこの名前を付けられない(設計 §8.1)。 */
export const OTHER_STORE_NAME = "その他";

/** AI に選ばせる売り場。グループの表示中の売り場だけを渡す。 */
export type ClassifyStore = { id: string; name: string };

export type ClassifyInput = {
  groupId: string;
  name: string;
  stores: ReadonlyArray<ClassifyStore>;
  now: number;
};

const INSTRUCTIONS = `買い物リストの品目を、売り場の一覧から1つ選んで振り分ける。
- store: 一覧の中で、その品目をいちばん買いそうな売り場。どれにも合わなければ「${OTHER_STORE_NAME}」。
- quantity と unit: その品目を1回買うときのふつうの数と単位。単位が要らなければ空文字。`;

/**
 * 品目の売り場・数・単位を AI で決める(設計 §8.1)。決められなければ null で、呼ぶ側は「その他」にする。
 * キーが無い・上限・API のエラー・時間切れ・返事の検証で落ちた、のどれでも null。例外は投げない(DB のエラーを除く)。
 * 回数は呼ぶ前に数え、戻すのは Anthropic の API が返事の前にエラーを返したときだけ(設計 §8.4)。
 */
export async function classifyWithAi({
  groupId,
  name,
  stores,
  now,
}: ClassifyInput): Promise<Placement | null> {
  const model = claudeModel(CLASSIFY_MODEL_ID);
  if (!model) {
    logger.info("ai: 振り分けを使わない(ANTHROPIC_API_KEY が無い)");
    return null;
  }
  const claim = await claimClassify(groupId, now, env.AI_APP_MONTHLY_LIMIT_CLASSIFY);
  if (!claim) {
    // 上限が0(AI_APP_MONTHLY_LIMIT_CLASSIFY を入れていない)か、グループの日・アプリの月の上限に当たった。
    logger.info("ai: 振り分けを使わない(回数の上限)", {
      appMonthlyLimit: env.AI_APP_MONTHLY_LIMIT_CLASSIFY,
    });
    return null;
  }
  const storeNames: [string, ...Array<string>] = [OTHER_STORE_NAME, ...stores.map((s) => s.name)];
  const timeout = AbortSignal.timeout(CLASSIFY_TIMEOUT_MS);
  try {
    const { output } = await generateText({
      model,
      // 送り直すと料金が掛かるのに回数は1つのままになり、8秒にも収まらないので、送り直さない。
      maxRetries: 0,
      abortSignal: timeout,
      instructions: INSTRUCTIONS,
      prompt: `品目: ${name}\n売り場: ${storeNames.join("、")}`,
      output: Output.object({
        schema: z.object({
          store: z.enum(storeNames),
          quantity: z.number().positive().max(QUANTITY_MAX),
          unit: z.enum(UNITS),
        }),
      }),
      // 一覧から1つ選ぶだけなので考えさせない。Haiku 5.5 は既定で考える(adaptive)ため、出力の
      // トークン(料金)と待ち時間が増える。考えるのを切れるのは effort が high 以下のときだけ。
      providerOptions: {
        anthropic: {
          thinking: { type: "disabled" },
          effort: "low",
        } satisfies AnthropicLanguageModelOptions,
      },
    });
    return {
      storeId: stores.find((s) => s.name === output.store)?.id ?? null,
      quantity: output.quantity,
      unit: output.unit,
      assignedBy: "ai",
    };
  } catch (error) {
    // 時間切れで打ち切ったときは、Anthropic がもう処理していて料金が掛かっているかもしれないので戻さない。
    const refunded = APICallError.isInstance(error) && !timeout.aborted;
    if (refunded) {
      await releaseClassify(claim);
    }
    // 品目名は書かない。理由を追えるよう、エラーの種類と API の返事だけを書く。
    logger.warn("ai: 振り分けに失敗したので「その他」にする", {
      timedOut: timeout.aborted,
      refunded,
      error: error instanceof Error ? error.name : typeof error,
      message: error instanceof Error ? error.message.slice(0, 500) : undefined,
      statusCode: APICallError.isInstance(error) ? error.statusCode : undefined,
      responseBody: APICallError.isInstance(error) ? error.responseBody?.slice(0, 1000) : undefined,
    });
    return null;
  }
}
