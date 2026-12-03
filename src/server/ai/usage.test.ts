import { aiUsageTable } from "@schema";
import { and, db, eq } from "void/db";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { APP_USAGE_ID, CLASSIFY_DAILY_LIMIT, claimClassify, releaseClassify } from "./usage";

vi.mock("void/db", async (importOriginal) =>
  (await import("../testing/sqliteD1")).withSqliteDb(importOriginal),
);

// JST の 2026-12-03 12:00。次の JST の日は UTC 15:00 から。
const NOW = Date.parse("2026-12-03T03:00:00Z");
const NEXT_JST_DAY = Date.parse("2026-12-03T15:00:00Z");
const NEXT_JST_MONTH = Date.parse("2026-12-31T15:00:00Z");
const MONTH = "2026-12";

beforeEach(async () => {
  await db.delete(aiUsageTable);
});

async function usage(groupId: string, month = MONTH) {
  const [row] = await db
    .select({
      classifyCount: aiUsageTable.classifyCount,
      classifyDay: aiUsageTable.classifyDay,
      classifyDayCount: aiUsageTable.classifyDayCount,
    })
    .from(aiUsageTable)
    .where(and(eq(aiUsageTable.groupId, groupId), eq(aiUsageTable.month, month)));
  return row;
}

function repeat(groupId: string, times: number): Array<string> {
  return Array.from({ length: times }, () => groupId);
}

function claimMany(groupIds: ReadonlyArray<string>, appLimit: number, now = NOW) {
  return Promise.all(groupIds.map((groupId) => claimClassify(groupId, now, appLimit)));
}

const granted = (claims: ReadonlyArray<unknown>) => claims.filter((claim) => claim !== null).length;

describe("claimClassify", () => {
  it("グループの日次は50回目まで通り、51回目で止まる。同時に呼んでも超えない", async () => {
    const claims = await claimMany(repeat("home", CLASSIFY_DAILY_LIMIT + 10), 1000);

    expect(granted(claims)).toBe(CLASSIFY_DAILY_LIMIT);
    expect(await usage("home")).toEqual({
      classifyCount: CLASSIFY_DAILY_LIMIT,
      classifyDay: "2026-12-03",
      classifyDayCount: CLASSIFY_DAILY_LIMIT,
    });
    expect((await usage(APP_USAGE_ID))?.classifyCount).toBe(CLASSIFY_DAILY_LIMIT);
  });

  it("JST の日が替わると、同じ月の行のまま日次を1から数える", async () => {
    await claimMany(repeat("home", CLASSIFY_DAILY_LIMIT), 1000);
    expect(await claimClassify("home", NOW, 1000)).toBeNull();

    expect(await claimClassify("home", NEXT_JST_DAY, 1000)).toEqual({
      groupId: "home",
      month: MONTH,
      day: "2026-12-04",
    });
    expect(await usage("home")).toEqual({
      classifyCount: CLASSIFY_DAILY_LIMIT + 1,
      classifyDay: "2026-12-04",
      classifyDayCount: 1,
    });
  });

  it("アプリ全体の月の上限は、グループをまたいで同時に呼んでも超えない。断られた分はグループの行に残らない", async () => {
    const groups = ["a", "b", "c"].flatMap((groupId) => repeat(groupId, 20));
    const claims = await claimMany(groups, 30);

    expect(granted(claims)).toBe(30);
    expect((await usage(APP_USAGE_ID))?.classifyCount).toBe(30);
    const groupDays = await Promise.all(
      ["a", "b", "c"].map(async (g) => (await usage(g))?.classifyDayCount ?? 0),
    );
    expect(groupDays.reduce((sum, n) => sum + n, 0)).toBe(30);
  });

  it("月が替わると、アプリ全体も新しい月の行で数える", async () => {
    await claimMany(["a", "b"], 2);
    expect(await claimClassify("c", NOW, 2)).toBeNull();

    expect(await claimClassify("c", NEXT_JST_MONTH, 2)).not.toBeNull();
    expect((await usage(APP_USAGE_ID, "2027-01"))?.classifyCount).toBe(1);
  });

  it("アプリ全体の上限が0なら数えずに断る", async () => {
    expect(await claimClassify("home", NOW, 0)).toBeNull();
    expect(await db.select().from(aiUsageTable)).toEqual([]);
  });
});

describe("releaseClassify", () => {
  it("グループの日次とアプリ全体の両方を1つ戻す", async () => {
    const [first, second] = await claimMany(["home", "home"], 1000);
    await releaseClassify(second!);

    expect(first).not.toBeNull();
    expect(await usage("home")).toMatchObject({ classifyCount: 1, classifyDayCount: 1 });
    expect((await usage(APP_USAGE_ID))?.classifyCount).toBe(1);
  });

  it("日が替わった後に戻しても、新しい日の数は減らさない", async () => {
    const claim = await claimClassify("home", NOW, 1000);
    await claimClassify("home", NEXT_JST_DAY, 1000);
    await releaseClassify(claim!);

    expect(await usage("home")).toEqual({
      classifyCount: 1,
      classifyDay: "2026-12-04",
      classifyDayCount: 1,
    });
  });
});
