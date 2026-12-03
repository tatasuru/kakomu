import { aiUsageTable, itemMemoryTable, storeTable } from "@schema";
import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { nameKey } from "../shared/normalize";
import { CLASSIFY_TIMEOUT_MS } from "./ai/classify";
import { APP_USAGE_ID } from "./ai/usage";
import { useAiModel } from "./testing/aiModel";
import { NOW, add, itemOf, memoryOf, resetItemRows } from "./testing/itemRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

const env = vi.hoisted(() => ({ AI_APP_MONTHLY_LIMIT_CLASSIFY: 1000 }));
vi.mock("void/env", () => ({ env }));

type DoGenerate = ConstructorParameters<typeof MockLanguageModelV4>[0] extends infer O
  ? O extends { doGenerate?: infer D }
    ? D
    : never
  : never;

function reply(output: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(output) }],
    finishReason: { unified: "stop" as const, raw: undefined },
    usage: {
      inputTokens: { total: 60, noCache: 60, cacheRead: undefined, cacheWrite: undefined },
      outputTokens: { total: 20, text: 20, reasoning: undefined },
    },
    warnings: [],
  };
}

function useModel(doGenerate: DoGenerate): MockLanguageModelV4 {
  const model = new MockLanguageModelV4({ doGenerate });
  useAiModel(model);
  return model;
}

function apiError(): APICallError {
  return new APICallError({
    message: "Overloaded",
    url: "https://api.anthropic.com/v1/messages",
    requestBodyValues: {},
    statusCode: 529,
  });
}

/** 振り分けの回数。[グループの日次, アプリ全体の月]。 */
async function classifyCounts(): Promise<[number, number]> {
  const rows = await db.select().from(aiUsageTable);
  const count = (groupId: string) =>
    rows.find((row) => row.groupId === groupId)?.classifyDayCount ?? 0;
  const app = rows.find((row) => row.groupId === APP_USAGE_ID)?.classifyCount ?? 0;
  return [count("home"), app];
}

/** モデルに送ったもの(instructions・prompt・返事の形)をつなげた文字列。 */
function sentText(model: MockLanguageModelV4): string {
  return JSON.stringify(model.doGenerateCalls.map((call) => [call.prompt, call.responseFormat]));
}

let supermarket: string;
let drugstore: string;

beforeEach(async () => {
  ({ supermarket, drugstore } = await resetItemRows());
  env.AI_APP_MONTHLY_LIMIT_CLASSIFY = 1000;
});

describe("resolvePlacement: AI で振り分ける", () => {
  it("覚えた品目にも辞書にも無い品目で AI を呼び、結果を ai として覚える。2回目は AI を呼ばない", async () => {
    const model = useModel(async () => reply({ store: "drugstore-1", quantity: 2, unit: "個" }));

    expect(itemOf(await add("ハンドソープ詰め替え"))).toMatchObject({
      storeId: drugstore,
      quantity: 2,
      unit: "個",
      assignedBy: "ai",
    });
    expect(await memoryOf("home")).toMatchObject([
      {
        nameKey: expect.any(String),
        displayName: "ハンドソープ詰め替え",
        storeId: drugstore,
        source: "ai",
        useCount: 1,
      },
    ]);

    // 同じ買うものにまとまる(F-4.4)。売り場と数・単位は覚えた品目から決まる。
    expect(itemOf(await add("ハンドソープ詰め替え"))).toMatchObject({ quantity: 4 });
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await classifyCounts()).toEqual([1, 1]);
  });

  it("送るのは品目名と表示中の売り場名だけ。非表示の売り場は選ばせない", async () => {
    await db.update(storeTable).set({ visible: false }).where(eq(storeTable.id, supermarket));
    const model = useModel(async () => reply({ store: "その他", quantity: 1, unit: "" }));

    await add("ハンドソープ詰め替え");

    const sent = sentText(model);
    expect(sent).toContain("ハンドソープ詰め替え");
    expect(sent).toContain("drugstore-1");
    expect(sent).not.toContain("supermarket-0");
    expect(sent).not.toContain("tatsu");
    expect(model.doGenerateCalls[0]?.providerOptions).toEqual({
      anthropic: { thinking: { type: "disabled" }, effort: "low" },
    });
  });

  it("AI が「その他」を選んだら、売り場なしで ai として覚える", async () => {
    useModel(async () => reply({ store: "その他", quantity: 1, unit: "" }));

    expect(itemOf(await add("切手"))).toMatchObject({ storeId: null, assignedBy: "ai" });
    expect(await memoryOf("home")).toMatchObject([{ storeId: null, source: "ai" }]);
  });

  it("辞書の品目では AI を呼ばない", async () => {
    const model = useModel(async () => reply({ store: "drugstore-1", quantity: 1, unit: "" }));

    expect(itemOf(await add("牛乳"))).toMatchObject({ assignedBy: "dictionary" });
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("AI を待つ間に人が覚えた品目を直していたら、その行を AI の結果で上書きしない", async () => {
    useModel(async () => {
      await db.insert(itemMemoryTable).values({
        groupId: "home",
        nameKey: nameKey("切手"),
        displayName: "切手",
        storeId: supermarket,
        quantity: 5,
        unit: "枚",
        source: "user",
        useCount: 3,
        lastUsedAt: NOW,
      });
      return reply({ store: "drugstore-1", quantity: 1, unit: "" });
    });

    await add("切手");

    expect(await memoryOf("home")).toMatchObject([{ storeId: supermarket, source: "user" }]);
  });
});

describe("resolvePlacement: AI が使えないときは「その他」にして、追加は止めない", () => {
  const fallback = { storeId: null, quantity: 1, unit: "", assignedBy: "fallback" };

  it("キーが無ければ(モデルが null)AI を呼ばず、回数も数えない", async () => {
    useAiModel(null);

    expect(itemOf(await add("切手"))).toMatchObject(fallback);
    expect(await db.select().from(aiUsageTable)).toEqual([]);
    expect(await memoryOf("home")).toEqual([]);
  });

  it("上限に達したら AI を呼ばない", async () => {
    env.AI_APP_MONTHLY_LIMIT_CLASSIFY = 1;
    const model = useModel(async () => reply({ store: "drugstore-1", quantity: 1, unit: "" }));

    expect(itemOf(await add("切手"))).toMatchObject({ assignedBy: "ai" });
    expect(itemOf(await add("はがき"))).toMatchObject(fallback);
    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await classifyCounts()).toEqual([1, 1]);
  });

  it("Anthropic の API のエラーでは回数を戻し、覚えない", async () => {
    useModel(async () => {
      throw apiError();
    });

    expect(itemOf(await add("切手"))).toMatchObject(fallback);
    expect(await classifyCounts()).toEqual([0, 0]);
    expect(await memoryOf("home")).toEqual([]);
  });

  it("返事が検証で落ちたら(一覧に無い売り場)回数は戻さない", async () => {
    useModel(async () => reply({ store: "ほかのグループの売り場", quantity: 1, unit: "" }));

    expect(itemOf(await add("切手"))).toMatchObject(fallback);
    expect(await classifyCounts()).toEqual([1, 1]);
    expect(await memoryOf("home")).toEqual([]);
  });

  it("8秒で打ち切る。打ち切ったときは、エラーが API のものでも回数を戻さない", async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const requested: Array<number> = [];
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      requested.push(ms);
      return timeout(10);
    });
    useModel(
      ({ abortSignal }) =>
        new Promise((_, reject) => {
          abortSignal?.addEventListener("abort", () => reject(apiError()));
        }),
    );

    expect(itemOf(await add("切手"))).toMatchObject(fallback);
    expect(requested).toEqual([CLASSIFY_TIMEOUT_MS]);
    expect(CLASSIFY_TIMEOUT_MS).toBe(8000);
    expect(await classifyCounts()).toEqual([1, 1]);
  });
});
