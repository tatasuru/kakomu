import type { AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { dishCacheTable } from "@schema";
import { APICallError, Output, streamText } from "ai";
import { and, db, eq, gt } from "void/db";
import { env } from "void/env";
import { logger } from "void/log";
import { DISH_ITEMS_MAX, dishOutputSchema } from "../../shared/dish";
import type { DishOutput } from "../../shared/dish";
import { nameKey } from "../../shared/normalize";
import { OTHER_STORE_NAME } from "../../shared/stores";
import { sha256Hex } from "../sha256";
import { claudeModel } from "./client";
import { aiErrorFields } from "./errorLog";
import { claimDish, releaseDish } from "./usage";

/** 料理からのモデル(設計 §8.2)。 */
export const DISH_MODEL_ID = "claude-haiku-5-5";

/** これを過ぎたら打ち切る。返事を流している途中でも切る。 */
export const DISH_TIMEOUT_MS = 45_000;

/** 結果を使い回す期間(設計 §8.3)。 */
export const DISH_CACHE_MS = 30 * 24 * 60 * 60 * 1000;

/** 出力のトークンの上限。25品で約1,500トークン(見積もり)なので、倍に余裕を見た。料金の上限にもなる。 */
const MAX_OUTPUT_TOKENS = 3000;

const INSTRUCTIONS = `家庭料理の材料と調味料を、買い物リストに入れる形で出す。
- ingredients: その料理に使う材料と調味料。${DISH_ITEMS_MAX}品まで。水は入れない。
- name: 店で買うときの名前(「豚こま切れ肉」「しょうゆ」)。
- amount: 指定の人数分で料理に使う量(「中3個」「大さじ2」)。
- buyQuantity と buyUnit: 店で買う数と単位。料理に使う量を、店で売っている単位に置き換える(しょうゆ大さじ2 → 1本)。単位が要らなければ空文字。
- store: 売り場の一覧の中で、その品をいちばん買いそうな売り場。どれにも合わなければ「${OTHER_STORE_NAME}」。
- kind: 肉・魚・野菜・豆腐など料理の中身は ingredient、しょうゆ・砂糖・油・だしの素などの調味料は seasoning。
- optional: なくても作れるもの(彩りの青み・薬味など)は true。`;

export type DishInput = {
  groupId: string;
  userId: string;
  dishName: string;
  servings: number;
  /** グループの表示中の売り場の名前。並べる順(position 順)。 */
  storeNames: ReadonlyArray<string>;
  now: number;
};

export type DishStart =
  /** 使い回せる結果があった。AI を呼ばず、回数も数えない(設計 §8.3)。 */
  | { kind: "cached"; output: DishOutput }
  /** AI の返事を流す。done は返事の最後まで読み終えると解ける。接続が切れても読み終えるよう、waitUntil に渡す。 */
  | { kind: "stream"; response: Response; done: Promise<void> }
  /** グループ・本人・アプリ全体のどれかの上限に当たった。 */
  | { kind: "limit" }
  /** ANTHROPIC_API_KEY が無い。 */
  | { kind: "unavailable" };

/**
 * 料理名から材料と調味料を出す(設計 §8.2)。使い回せる結果 → 上限 → AI の順に見る。
 * 回数は呼ぶ前に数え、戻すのは Anthropic の API が返事の最初の部分より前にエラーを返したときだけ(設計 §8.4)。
 * 接続が切れても、時間切れでも、検証で落ちても戻さない。
 */
export async function startDish(input: DishInput): Promise<DishStart> {
  const cached = await cachedDish(input);
  if (cached) {
    return { kind: "cached", output: cached };
  }
  const schema = dishOutputSchema(input.storeNames);
  const cacheKey = await dishCacheKey(input);

  const model = claudeModel(DISH_MODEL_ID);
  if (!model) {
    logger.info("ai: 料理からを使わない(ANTHROPIC_API_KEY が無い)");
    return { kind: "unavailable" };
  }
  const claim = await claimDish(
    input.groupId,
    input.userId,
    input.now,
    env.AI_APP_MONTHLY_LIMIT_DISH,
  );
  if (!claim) {
    logger.info("ai: 料理からを使わない(回数の上限)", {
      appMonthlyLimit: env.AI_APP_MONTHLY_LIMIT_DISH,
    });
    return { kind: "limit" };
  }

  const timeout = AbortSignal.timeout(DISH_TIMEOUT_MS);
  // 返事の最初の部分が届いたか。届いた後のエラーでは回数を戻さない(設計 §8.4)。
  let started = false;
  const result = streamText({
    model,
    // 送り直すと料金が掛かるのに回数は1つのままになるので、送り直さない。
    maxRetries: 0,
    abortSignal: timeout,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    instructions: INSTRUCTIONS,
    prompt: `料理: ${input.dishName}\n人数: ${input.servings}人分\n売り場: ${[OTHER_STORE_NAME, ...input.storeNames].join("、")}`,
    // 返事の形を Anthropic に渡し(output_config.format)、最後に検証する。途中の部分の読み取りは画面の useObject が行うので、
    // サーバーでは切る。AI SDK は届くたびに、それまでの全文を読み直す。25品(約3,100文字)を4文字ずつ受けると
    // 780回で約12ms(手元の Node で測った)になり、Workers Free の CPU 時間の上限(10ms)を超えるため。
    output: { ...Output.object({ schema }), parsePartialOutput: async () => undefined },
    // 材料を並べるだけなので考えさせない。Haiku 5.5 は既定で考える(adaptive)ため、出力のトークンと待ち時間が増える。
    providerOptions: {
      anthropic: {
        thinking: { type: "disabled" },
        effort: "medium",
      } satisfies AnthropicLanguageModelOptions,
    },
    onChunk: ({ chunk }) => {
      if (chunk.type === "text-delta") {
        started = true;
      }
    },
    onError: async ({ error }) => {
      // 時間切れで打ち切ったときは、Anthropic がもう処理していて料金が掛かっているかもしれないので戻さない。
      const refunded = APICallError.isInstance(error) && !timeout.aborted && !started;
      if (refunded) {
        await releaseDish(claim);
      }
      // 料理名は書かない。
      logger.warn("ai: 料理からに失敗した", {
        started,
        timedOut: timeout.aborted,
        refunded,
        ...aiErrorFields(error),
      });
    },
    onEnd: async ({ output }) => {
      // 検証を通った返事だけを使い回す。古い行があれば置き換える。
      if (!output) {
        logger.warn("ai: 料理からの返事が形に合わなかった");
        return;
      }
      const row = { cacheKey, result: JSON.stringify(output), createdAt: input.now };
      await db
        .insert(dishCacheTable)
        .values(row)
        .onConflictDoUpdate({
          target: dishCacheTable.cacheKey,
          set: { result: row.result, createdAt: row.createdAt },
        });
    },
  });
  return {
    kind: "stream",
    response: result.toTextStreamResponse({ headers: { "cache-control": "no-store" } }),
    done: Promise.resolve(result.consumeStream()),
  };
}

/** 使い回せる結果(設計 §8.3)。無いか、30日を過ぎたか、今の売り場と形が合わなければ null。 */
export async function cachedDish(
  input: Pick<DishInput, "dishName" | "servings" | "storeNames" | "now">,
): Promise<DishOutput | null> {
  const [cached] = await db
    .select({ result: dishCacheTable.result })
    .from(dishCacheTable)
    .where(
      and(
        eq(dishCacheTable.cacheKey, await dishCacheKey(input)),
        gt(dishCacheTable.createdAt, input.now - DISH_CACHE_MS),
      ),
    );
  const hit = cached && dishOutputSchema(input.storeNames).safeParse(JSON.parse(cached.result));
  return hit?.data ?? null;
}

/**
 * 使い回しのキー(設計 §5.1 の dish_cache)。料理名の正規化・人数・売り場の名前の並びを JSON の配列にしてから sha256 にする。
 * 文字列をそのまま連結すると、料理名の末尾の数字と人数などで、別の組み合わせが同じキーになるため。
 */
export function dishCacheKey({
  dishName,
  servings,
  storeNames,
}: Pick<DishInput, "dishName" | "servings" | "storeNames">): Promise<string> {
  return sha256Hex(JSON.stringify([nameKey(dishName), servings, storeNames]));
}
