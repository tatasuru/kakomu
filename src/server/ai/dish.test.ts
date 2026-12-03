import { aiUsageTable, aiUserUsageTable, dishCacheTable } from "@schema";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { db } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { DishOutput } from "../../shared/dish";
import { insertGroup, resetGroupRows } from "../testing/groupRows";
import { apiError, rejectOnAbort, shortenTimeouts, useAiModel } from "../testing/aiModel";
import { DISH_CACHE_MS, DISH_TIMEOUT_MS, startDish } from "./dish";
import type { DishInput, DishStart } from "./dish";
import { APP_USAGE_ID } from "./usage";

vi.mock("void/db", async (importOriginal) =>
  (await import("../testing/sqliteD1")).withSqliteDb(importOriginal),
);

const env = vi.hoisted(() => ({ AI_APP_MONTHLY_LIMIT_DISH: 1000 }));
vi.mock("void/env", () => ({ env }));

const NOW = Date.parse("2026-12-03T03:00:00Z");

const OUTPUT: DishOutput = {
  ingredients: [
    {
      name: "じゃがいも",
      amount: "中3個",
      buyQuantity: 3,
      buyUnit: "個",
      store: "スーパー",
      kind: "ingredient",
      optional: false,
    },
    {
      name: "しょうゆ",
      amount: "大さじ3",
      buyQuantity: 1,
      buyUnit: "本",
      store: "スーパー",
      kind: "seasoning",
      optional: false,
    },
  ],
};

type DoStream = NonNullable<ConstructorParameters<typeof MockLanguageModelV4>[0]>["doStream"];

/** モデルが流す部品(LanguageModelV4StreamPart)。 */
type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

const FINISH = {
  type: "finish",
  finishReason: { unified: "stop", raw: undefined },
  usage: {
    inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 200, text: 200, reasoning: undefined },
  },
} satisfies StreamPart;

/** JSON の文字列を、8文字ずつの text-delta にして流す部品の並び。 */
function textParts(text: string): Array<StreamPart> {
  const deltas = text.match(/[\s\S]{1,8}/g) ?? [];
  return [
    { type: "text-start", id: "t" },
    ...deltas.map((delta) => ({ type: "text-delta" as const, id: "t", delta })),
    { type: "text-end", id: "t" },
  ];
}

function useModel(doStream: DoStream): MockLanguageModelV4 {
  const model = new MockLanguageModelV4({ doStream });
  useAiModel(model);
  return model;
}

/** 返事を流すモデル。parts を省くと OUTPUT を流して終わる。 */
function useStreamingModel(
  parts: Array<StreamPart> = [...textParts(JSON.stringify(OUTPUT)), FINISH],
) {
  return useModel(async () => ({
    stream: simulateReadableStream({ chunks: parts, chunkDelayInMs: 0 }),
  }));
}

function start(extra: Partial<DishInput> = {}): Promise<DishStart> {
  return startDish({
    groupId: "home",
    userId: "tatsu",
    dishName: "肉じゃが",
    servings: 2,
    storeNames: ["スーパー", "ドラッグストア"],
    now: NOW,
    ...extra,
  });
}

/** 流れてきた本文を全部読む。 */
async function readAll(result: DishStart): Promise<string> {
  if (result.kind !== "stream") {
    throw new Error(`流れなかった: ${result.kind}`);
  }
  const text = await result.response.text();
  await result.done;
  return text;
}

/** 料理からの回数。[グループ, 本人, アプリ全体]。 */
async function dishCounts(): Promise<[number, number, number]> {
  const groups = await db.select().from(aiUsageTable);
  const users = await db.select().from(aiUserUsageTable);
  const group = (id: string) => groups.find((row) => row.groupId === id)?.dishCount ?? 0;
  return [group("home"), users[0]?.dishCount ?? 0, group(APP_USAGE_ID)];
}

beforeEach(async () => {
  await resetGroupRows();
  await insertGroup("home", "tatsu");
  env.AI_APP_MONTHLY_LIMIT_DISH = 1000;
});

describe("startDish", () => {
  it("返事を流し、検証を通ったら使い回す。同じ料理・人数の2回目は AI を呼ばず、回数も減らさない", async () => {
    const model = useStreamingModel();

    expect(JSON.parse(await readAll(await start()))).toEqual(OUTPUT);
    expect(await dishCounts()).toEqual([1, 1, 1]);

    // 料理名の空白や全角・半角の違いは同じ料理とみなす。
    const again = await start({ dishName: "肉 じゃが" });
    expect(again).toEqual({ kind: "cached", output: OUTPUT });
    expect(model.doStreamCalls).toHaveLength(1);
    expect(await dishCounts()).toEqual([1, 1, 1]);
  });

  it("人数か売り場の並びが違えば使い回さない。30日を過ぎた結果も使わない", async () => {
    const model = useStreamingModel();
    await readAll(await start());

    // readAll は流れなかったら(使い回したら)落ちる。
    await readAll(await start({ servings: 3 }));
    await readAll(await start({ storeNames: ["ドラッグストア", "スーパー"] }));
    await readAll(await start({ now: NOW + DISH_CACHE_MS + 1 }));
    expect(model.doStreamCalls).toHaveLength(4);
  });

  it("送るのは料理名・人数・売り場名だけ。考えさせない", async () => {
    const model = useStreamingModel();
    await readAll(await start());

    const sent = JSON.stringify(model.doStreamCalls[0]?.prompt);
    expect(sent).toContain("肉じゃが");
    expect(sent).toContain("2人分");
    expect(sent).toContain("スーパー、ドラッグストア");
    expect(sent).not.toContain("tatsu");
    expect(sent).not.toContain("home");
    expect(model.doStreamCalls[0]?.providerOptions).toEqual({
      anthropic: { thinking: { type: "disabled" }, effort: "medium" },
    });
  });

  it("キーが無ければ AI を呼ばず、回数も数えない", async () => {
    useAiModel(null);

    expect(await start()).toEqual({ kind: "unavailable" });
    expect(await db.select().from(aiUsageTable)).toEqual([]);
  });

  it("上限に当たったら AI を呼ばない", async () => {
    env.AI_APP_MONTHLY_LIMIT_DISH = 1;
    const model = useStreamingModel();
    await readAll(await start());

    expect(await start({ dishName: "カレー" })).toEqual({ kind: "limit" });
    expect(model.doStreamCalls).toHaveLength(1);
  });

  it("返事の前に Anthropic の API がエラーを返したら、回数を戻す", async () => {
    useModel(async () => {
      throw apiError();
    });

    const result = await start();
    await expect(readAll(result)).resolves.toBe("");
    expect(await dishCounts()).toEqual([0, 0, 0]);
    expect(await db.select().from(dishCacheTable)).toEqual([]);
  });

  it("返事の途中のエラーでは戻さない", async () => {
    const text = JSON.stringify(OUTPUT);
    useStreamingModel([...textParts(text.slice(0, 40)), { type: "error", error: apiError() }]);

    const result = await start();
    await readAll(result).catch(() => undefined);
    expect(await dishCounts()).toEqual([1, 1, 1]);
    expect(await db.select().from(dishCacheTable)).toEqual([]);
  });

  it("返事の途中で接続が切れても回数は戻さず、最後まで読んで使い回す", async () => {
    useStreamingModel();

    const result = await start();
    if (result.kind !== "stream") {
      throw new Error("流れなかった");
    }
    const reader = result.response.body!.getReader();
    await reader.read();
    await reader.cancel();
    await result.done;

    expect(await dishCounts()).toEqual([1, 1, 1]);
    expect(await start()).toEqual({ kind: "cached", output: OUTPUT });
  });

  it("返事が形に合わなければ(一覧に無い売り場)使い回さず、回数も戻さない", async () => {
    const wrong = { ingredients: [{ ...OUTPUT.ingredients[0], store: "ほかの店" }] };
    useStreamingModel([...textParts(JSON.stringify(wrong)), FINISH]);

    await readAll(await start());
    expect(await dishCounts()).toEqual([1, 1, 1]);
    expect(await db.select().from(dishCacheTable)).toEqual([]);
  });

  it("時間切れで打ち切ったら、エラーが API のものでも回数を戻さない", async () => {
    const requested = shortenTimeouts();
    useModel(rejectOnAbort);

    await readAll(await start()).catch(() => undefined);
    expect(requested).toEqual([DISH_TIMEOUT_MS]);
    expect(await dishCounts()).toEqual([1, 1, 1]);
  });
});
