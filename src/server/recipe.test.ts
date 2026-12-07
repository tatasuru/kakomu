import { aiUsageTable, dishCacheTable, dishLogTable, dishRecipeTable } from "@schema";
import { MockLanguageModelV4 } from "ai/test";
import { db } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { nameKey } from "../shared/normalize";
import type { Recipe } from "../shared/recipe";
import { dishCacheKey } from "./ai/dish";
import { RECIPE_TIMEOUT_MS } from "./ai/recipe";
import { RECIPE_GROUP_MONTHLY_LIMIT } from "./ai/usage";
import { deleteGroup } from "./groups";
import { ensureRecipe, findDish } from "./recipe";
import { apiError, rejectOnAbort, shortenTimeouts, useAiModel } from "./testing/aiModel";
import { NOW, resetItemRows } from "./testing/itemRows";

vi.mock("void/db", async (importOriginal) =>
  (await import("./testing/sqliteD1")).withSqliteDb(importOriginal),
);

const env = vi.hoisted(() => ({ AI_APP_MONTHLY_LIMIT_RECIPE: 1000 }));
vi.mock("void/env", () => ({ env }));

const RECIPE: Recipe = {
  ingredients: [{ name: "じゃがいも", amount: "中3個" }],
  steps: ["じゃがいもを切る。", "水300mlで15分煮る。"],
};

type DoGenerate = NonNullable<ConstructorParameters<typeof MockLanguageModelV4>[0]>["doGenerate"];

function useModel(doGenerate: DoGenerate): MockLanguageModelV4 {
  const model = new MockLanguageModelV4({ doGenerate });
  useAiModel(model);
  return model;
}

const reply = (recipe: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(recipe) }],
  finishReason: { unified: "stop" as const, raw: undefined },
  usage: {
    inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: 1, reasoning: undefined },
  },
  warnings: [],
});

const useRecipe = (recipe: unknown = RECIPE) => useModel(async () => reply(recipe));

async function insertDish(
  id: string,
  { groupId = "home", dishName = "肉じゃが", servings = 2 } = {},
) {
  await db.insert(dishLogTable).values({
    id,
    groupId,
    dishName,
    dishKey: nameKey(dishName),
    servings,
    itemCount: 1,
    createdBy: null,
    createdAt: NOW,
  });
}

const ensure = (dishId = "d1", extra: { groupId?: string; regenerate?: boolean } = {}) =>
  ensureRecipe({ groupId: "home", dishId, now: NOW, ...extra });

/** レシピの回数。グループとアプリ全体の行。 */
const recipeCounts = async () =>
  (await db.select().from(aiUsageTable)).map((row) => row.recipeCount);

beforeEach(async () => {
  env.AI_APP_MONTHLY_LIMIT_RECIPE = 1000;
  await resetItemRows();
  await insertDish("d1");
});

describe("ensureRecipe", () => {
  it("作って保存し、同じ料理・同じ人数では AI を呼ばずに返す", async () => {
    const model = useRecipe();
    await insertDish("d2");

    expect(await ensure("d1")).toEqual({ ok: true, recipe: RECIPE });
    expect(await ensure("d2")).toEqual({ ok: true, recipe: RECIPE });

    expect(model.doGenerateCalls).toHaveLength(1);
    expect(await recipeCounts()).toEqual([1, 1]);
    expect((await findDish("home", "d1"))?.recipe).toEqual(RECIPE);
  });

  it("人数が違えば別に作る", async () => {
    const model = useRecipe();
    await insertDish("d4", { servings: 4 });

    await ensure("d1");
    await ensure("d4");

    expect(model.doGenerateCalls).toHaveLength(2);
    expect(await db.select().from(dishRecipeTable)).toHaveLength(2);
  });

  it("料理からの結果が残っていれば、その材料と分量を送り、そのまま保存する", async () => {
    const model = useRecipe();
    const storeNames = ["supermarket-0", "drugstore-1"];
    await db.insert(dishCacheTable).values({
      cacheKey: await dishCacheKey({ dishName: "肉じゃが", servings: 2, storeNames }),
      result: JSON.stringify({
        ingredients: [
          {
            name: "牛こま切れ肉",
            amount: "150g",
            buyQuantity: 1,
            buyUnit: "パック",
            store: "supermarket-0",
            kind: "ingredient",
            optional: false,
          },
        ],
      }),
      createdAt: NOW,
    });

    const result = await ensure();

    expect(JSON.stringify(model.doGenerateCalls[0]?.prompt)).toContain("牛こま切れ肉 150g");
    expect(result).toEqual({
      ok: true,
      recipe: { ingredients: [{ name: "牛こま切れ肉", amount: "150g" }], steps: RECIPE.steps },
    });
  });

  it("ほかのグループの料理は読めず、AI も呼ばない", async () => {
    const model = useRecipe();
    await ensure();

    expect(await findDish("others", "d1")).toBeNull();
    expect(await ensure("d1", { groupId: "others" })).toEqual({ ok: false, reason: "not_found" });
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  it("ほかのグループが同じ料理を作っていても、そのレシピは使わない", async () => {
    useRecipe();
    await insertDish("o1", { groupId: "others" });
    await ensure("o1", { groupId: "others" });

    expect((await findDish("home", "d1"))?.recipe).toBeNull();
  });

  it("API のエラーでは回数を戻し、何も残さない", async () => {
    useModel(async () => {
      throw apiError();
    });

    expect(await ensure()).toEqual({ ok: false, reason: "failed" });
    expect(await recipeCounts()).toEqual([0, 0]);
    expect(await db.select().from(dishRecipeTable)).toEqual([]);
  });

  it("時間切れでは回数を戻さない", async () => {
    const requested = shortenTimeouts();
    useModel(rejectOnAbort);

    expect(await ensure()).toEqual({ ok: false, reason: "failed" });
    expect(requested).toContain(RECIPE_TIMEOUT_MS);
    expect(await recipeCounts()).toEqual([1, 1]);
  });

  it("手順の無い返事は保存しない", async () => {
    useRecipe({ ...RECIPE, steps: [] });

    expect(await ensure()).toEqual({ ok: false, reason: "failed" });
    expect(await db.select().from(dishRecipeTable)).toEqual([]);
  });

  it("同時に作っても、先に保存した1つを両方に返す", async () => {
    let calls = 0;
    useModel(async () => {
      calls += 1;
      return reply({ ...RECIPE, steps: [`${calls}番目のレシピ`] });
    });

    const [a, b] = await Promise.all([ensure(), ensure()]);

    expect(calls).toBe(2);
    expect(a).toEqual(b);
    expect(a).toEqual({ ok: true, recipe: (await findDish("home", "d1"))?.recipe });
  });

  it("作り直すと上書きし、失敗したら前のレシピを残す", async () => {
    useRecipe();
    await ensure();
    const next = { ...RECIPE, steps: ["圧力鍋で煮る。"] };
    useRecipe(next);
    expect(await ensure("d1", { regenerate: true })).toEqual({ ok: true, recipe: next });

    useAiModel(null);
    expect(await ensure("d1", { regenerate: true })).toEqual({ ok: false, reason: "failed" });
    expect((await findDish("home", "d1"))?.recipe).toEqual(next);
  });

  it("グループの月の上限で断る", async () => {
    const model = useRecipe();
    for (let i = 0; i < RECIPE_GROUP_MONTHLY_LIMIT; i += 1) {
      await ensure("d1", { regenerate: true });
    }

    expect(await ensure("d1", { regenerate: true })).toEqual({ ok: false, reason: "limit" });
    expect(model.doGenerateCalls).toHaveLength(RECIPE_GROUP_MONTHLY_LIMIT);
  });

  it("アプリ全体の上限で断ったら、グループの回数を戻す", async () => {
    useRecipe();
    env.AI_APP_MONTHLY_LIMIT_RECIPE = 1;
    await ensure();

    expect(await ensure("d1", { regenerate: true })).toEqual({ ok: false, reason: "limit" });
    expect(await recipeCounts()).toEqual([1, 1]);
  });
});

it("グループを消すと、レシピも消える", async () => {
  useRecipe();
  await ensure();

  await deleteGroup("home");

  expect(await db.select().from(dishRecipeTable)).toEqual([]);
});
