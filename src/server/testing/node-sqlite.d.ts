// テスト専用。@types/node を入れずに node:sqlite(Node 24)を使うための、使う分だけの型。
// @types/node を依存に足したら、このファイルは消す(同じモジュールの型が2つになるため)。
declare module "node:sqlite" {
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
  }

  export interface StatementSync {
    all(...params: Array<unknown>): Array<unknown>;
    run(...params: Array<unknown>): { changes: number | bigint };
    setReturnArrays(enabled: boolean): void;
  }
}
