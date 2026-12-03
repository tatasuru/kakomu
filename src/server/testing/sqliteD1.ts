import { DatabaseSync } from "node:sqlite";
import type { createDb } from "void/db";

const migrations = import.meta.glob<string>("../../../db/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** D1 への往復の代わりに、ほかの要求へ順番を譲る。譲らないと、同時に届いた要求の文が混ざらない。 */
function roundTrip(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * テスト専用。db/migrations をすべて当てたメモリ上の SQLite を、D1 の形にして `createDb` に渡す。
 * `vi.mock("void/db")` の db と差し替えると、上限の SQL を本物の SQLite で動かせる。
 * D1 とは書き込みの並び方や制限が違うので、D1 でしか起きないことは pnpm dev で確かめる。
 */
export function createSqliteDb(create: typeof createDb): ReturnType<typeof createDb> {
  const sqlite = new DatabaseSync(":memory:");
  for (const path of Object.keys(migrations).sort()) {
    sqlite.exec(migrations[path]);
  }

  // drizzle-orm/d1 が使う prepare(sql).bind(...).all / raw / run と batch だけを持つ。
  const prepare = (query: string) => ({
    bind: (...params: Array<unknown>) => ({
      query,
      params,
      all: async () => {
        await roundTrip();
        return { results: sqlite.prepare(query).all(...params) };
      },
      raw: async () => {
        await roundTrip();
        const statement = sqlite.prepare(query);
        statement.setReturnArrays(true);
        return statement.all(...params);
      },
      run: async () => {
        await roundTrip();
        return {
          results: [],
          meta: { changes: Number(sqlite.prepare(query).run(...params).changes) },
        };
      },
    }),
  });
  type Bound = { query: string; params: Array<unknown> };
  // D1 の batch と同じく、全部が通るか、どれも残らないかにする。
  const batch = async (statements: Array<Bound>) => {
    await roundTrip();
    sqlite.exec("BEGIN");
    try {
      const results = statements.map(({ query, params }) => ({
        results: sqlite.prepare(query).all(...params),
      }));
      sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  };
  const d1 = { prepare, batch, withSession: () => d1 };
  // D1Database の全部は持たない(drizzle が呼ぶ分だけ)ので、型を言い切るしかない。
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, quality/no-chained-type-assertions
  return create(d1 as unknown as Parameters<typeof createDb>[0]);
}

/**
 * `vi.mock("void/db", ...)` の中身。void/db のほかの関数はそのまま使い、db だけを createSqliteDb に替える。
 * vi.mock はファイルの先頭に巻き上げられ、import した名前を使えないので、テストからは動的な import で呼ぶ。
 */
export async function withSqliteDb<T extends { createDb: typeof createDb }>(
  importOriginal: () => Promise<T>,
): Promise<T & { db: ReturnType<typeof createDb> }> {
  const actual = await importOriginal();
  return { ...actual, db: createSqliteDb(actual.createDb) };
}
