import type { AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { APICallError, Output, generateText } from "ai";
import { env } from "void/env";
import { logger } from "void/log";
import type { z } from "zod";
import { RECIPE_STEPS_MAX, recipeSchema } from "../../shared/recipe";
import type { Recipe } from "../../shared/recipe";
import { claudeModel } from "./client";
import { aiErrorFields } from "./errorLog";
import { claimRecipe, releaseRecipe } from "./usage";

const RECIPE_MODEL_ID = "claude-haiku-5-5";

/** これを過ぎたら打ち切る。応答の後に waitUntil で動けるのは30秒までなので、保存の分を残す。 */
export const RECIPE_TIMEOUT_MS = 25_000;

const MAX_OUTPUT_TOKENS = 2000;

const INSTRUCTIONS = `家庭料理のレシピを書く。
- ingredients: 材料と調味料の名前と、指定の人数分の分量(「中3個」「大さじ2」)。
- steps: 作り方。材料を渡されたら、その材料と分量で書く。${RECIPE_STEPS_MAX}手順まで。1手順は1〜2文。番号は付けない。火加減と時間を書く。水を使うときは量も書く。
- 肉・魚・卵は中まで火を通す手順にし、火が通った目安を書く。`;

export type RecipeInput = {
  groupId: string;
  dishName: string;
  servings: number;
  /** 料理からで出した材料と分量。分からなければ null で、AI が決める。 */
  ingredients: Recipe["ingredients"] | null;
  now: number;
};

export type RecipeResult =
  | { ok: true; recipe: Recipe }
  /** limit は回数の上限。failed はキーが無い・API のエラー・時間切れ・返事の検証で落ちた。 */
  | { ok: false; reason: "limit" | "failed" };

/** レシピを AI で作る。回数の数え方と戻し方は振り分けと同じ(設計 §8.4)。例外は投げない(DB のエラーを除く)。 */
export async function generateRecipe(input: RecipeInput): Promise<RecipeResult> {
  const model = claudeModel(RECIPE_MODEL_ID);
  if (!model) {
    logger.info("ai: レシピを使わない(ANTHROPIC_API_KEY が無い)");
    return { ok: false, reason: "failed" };
  }
  const claim = await claimRecipe(input.groupId, input.now, env.AI_APP_MONTHLY_LIMIT_RECIPE);
  if (!claim) {
    logger.info("ai: レシピを使わない(回数の上限)");
    return { ok: false, reason: "limit" };
  }
  const known = input.ingredients?.map(({ name, amount }) => `${name} ${amount}`).join("、");
  // 材料が分かっていれば手順だけを返させ、出力のトークンを減らす。
  const schema: z.ZodType<Pick<Recipe, "steps"> & Partial<Recipe>> = input.ingredients
    ? recipeSchema.pick({ steps: true })
    : recipeSchema;
  const timeout = AbortSignal.timeout(RECIPE_TIMEOUT_MS);
  try {
    const { output } = await generateText({
      model,
      // 送り直すと料金が掛かるのに回数は1つのままになるので、送り直さない。
      maxRetries: 0,
      abortSignal: timeout,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      instructions: INSTRUCTIONS,
      prompt: `料理: ${input.dishName}\n人数: ${input.servings}人分${known ? `\n材料: ${known}` : ""}`,
      output: Output.object({ schema }),
      providerOptions: {
        anthropic: {
          thinking: { type: "disabled" },
          effort: "medium",
        } satisfies AnthropicLanguageModelOptions,
      },
    });
    return {
      ok: true,
      recipe: {
        ingredients: input.ingredients ?? output.ingredients ?? [],
        steps: output.steps,
      },
    };
  } catch (error) {
    // 時間切れで打ち切ったときは、料金が掛かっているかもしれないので戻さない。
    const refunded = APICallError.isInstance(error) && !timeout.aborted;
    if (refunded) {
      await releaseRecipe(claim);
    }
    // 料理名は書かない。
    logger.warn("ai: レシピに失敗した", {
      timedOut: timeout.aborted,
      refunded,
      ...aiErrorFields(error),
    });
    return { ok: false, reason: "failed" };
  }
}
