# テスト戦略

作成日: 2026-12-03 / 更新日: 2026-12-03

## レーン

| レーン | 対象 | 実行 |
|---|---|---|
| 単体(Vitest) | `src/shared/` の純関数(正規化・入力の読み取り・単位の増減・JST の日付・招待コード)、`src/server/` のうち DB を差し替えて試せるもの(売り場の決め方の順番、AI の返事の検証と「その他」への落とし方、上限の判定) | `pnpm test`(`vp test`) |
| 整形・lint・型 | 全体 | `pnpm check` / `pnpm typecheck` |
| 手動(ブラウザ) | ログイン、グループの作成・参加、2つのブラウザでのリアルタイムの反映、料理から、PC とスマホの幅 | 計画の各タスクの「確かめること」 |

- テストは `tests/` か、対象の横の `src/**/*.test.ts` に置く。`routes/` と `pages/` に置かない(ルートになるため。`node_modules/void/docs/guide/testing.md`)。
- `void/db`・`void/kv` などのバインディングは `vi.mock()` で差し替える(Void のテストは Node で動き、Worker も migration も起動しない)。
- 上限のように SQL の条件で決まる処理は、`void/db` の `db` を `src/server/testing/sqliteD1.ts` の `createSqliteDb` に差し替えて、migration を当てた本物の SQLite で試す(`src/server/loginCode.test.ts`)。この db は1文ごとにほかの要求へ順番を譲る。そのため、`Promise.all` で同時に送るテストでは、読んでから書く実装が上限を超え、テストが落ちる。
- AI は呼ばない。`vite.config.ts` の `test.setupFiles`(`src/server/testing/setup.ts`)が、全テストで `src/server/ai/client.ts` を差し替える。モデルは既定で null(キーが無い形)になり、AI を試すテストは `useAiModel` で AI SDK の `MockLanguageModelV4`(`ai/test`。ai 7.0)を渡す(`src/server/classify.test.ts`)。
- メールは呼ばない。`src/server/email.ts` の送信関数を差し替え、件名と本文に6桁のコードが入ることを確かめる。

## 必ず書くテスト

| 対象 | 確かめること |
|---|---|
| `nameKey` | 全角半角・カタカナひらがな・空白の違いがそろう。「牛乳」と「ぎゅうにゅう」が同じ、「牛乳」と「低脂肪乳」が別 |
| `parseItemInput` | [mvp-design §6.4](../specs/mvp-design.md#64-数量) の表の行をすべて。単位でない語が名前に残る |
| 増減量 | 単位ごとの増減(1・100・0.5)と、0 にならないこと |
| `jstDayStart` / `jstMonth` | UTC 14:59 と 15:00(JST の 23:59 と 0:00)、月末の境目 |
| 招待コード | 8文字で、使う文字だけでできている。ハイフン・空白・小文字の入力を受け付ける。期限切れ・取り消し済み・上限の人を区別する。メンバーを外すと、それまでのコードが取り消される |
| `safeRedirect` | `/g/x` は通る。`//evil.example`・`/\evil.example`・`/\t/evil.example`・`https://evil.example`・`javascript:alert(1)` は `/` になる |
| `resolvePlacement` | 覚えた品目 → 辞書 → AI の順。`user` の行を AI の結果で上書きしない。AI の失敗で「その他」になる |
| 上限 | 30回目は通り、31回目は止まる。グループ・人・アプリ全体のどれか1つで止まったとき、先に増やした行が増えたまま残らない。Anthropic の API のエラーでは回数が戻り、接続が切れたときは戻らない。振り分けの日次は日付が替わると1から数える |
| 権限 | `requireMember` が、ほかのグループの ID で 404 を返す。品目の API が、ほかのグループの品目 id を渡されても触らない。ほかのグループの品目と同じ id で追加しても、その行を返さず、書き換えもしない。ほかのグループの `storeId` を渡すと断る |
| メールの送信数 | 同じアドレスへの60秒以内の2通目と、1日81通目を送らない。パスワード再設定のパスが 404 になる |

## 手でしか確かめられないもの

- メールのコードが実際に届くこと(Resend。本番の宛先で確かめる)。
- Google でのログイン(ローカルは `http://localhost:5173` をリダイレクト先に登録してから)。
- 2つのブラウザで同じグループを開き、片方の追加・購入済みがもう片方にすぐ出ること。片方をオフラインにして戻したとき、読み直しで揃うこと。
- iOS Safari と Android Chrome で、ホーム画面に追加して開けること(PWA)。
- 画面の読み上げ(VoiceOver)で、購入済みの状態と処理中が伝わること。

## バンドルの確認

2つで確かめ、どちらも CI に入れる(計画の P0-1a)。

- `pnpm build` の後、`dist/client` に秘密値の名前が無いこと。

  ```bash
  test -d dist/client
  ! grep -roE "ANTHROPIC_API_KEY|RESEND_API_KEY" dist/client
  ```

- 画面のコード(`pages/**`・`src/client/**`。`pages/**/*.server.ts` は除く)が `src/server/**` とサーバー専用の `void` のモジュールを import していないこと。oxlint の `no-restricted-imports`(`vite.config.ts` の `lint.overrides`)で止める。`void` は、画面で使えるもの(`void/client`・`void/env`・`void/routes`・`void/ws`・`void/live/client`・`void/sse/client`)以外をすべて禁じる。Void に新しいサーバー用のモジュールが増えても、許可を足すまで止まる。型だけの import(`import type { AuthUser } from "void/auth"`)は通す。Vite はクライアントのバンドルにモジュールのパスを残さないので、`src/server/` を grep しても捕まらない(P0 の試作で確かめた)。

## 書かないこと

- テストの件数は文書に書かない(ずれるため)。
- 画面の E2E(Playwright)は MVP では入れない。画面が固まってから、ログイン → 追加 → 購入済み の1本から検討する。
