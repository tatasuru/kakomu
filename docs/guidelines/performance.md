# 速さの測り方

作成: 2026-12-03

画面の遷移やアプリを開いたときの待ちが、どこで生まれているかを測る手順。直す前に測り、直した後に同じ手順で測り直す。

## サーバーが返す時間(Server-Timing)

ページの loader の返事には、`Server-Timing` の見出しが付く(`src/server/page.ts` の `pageHeaders`、`src/server/timing.ts`)。

| 項目 | 中身 |
| --- | --- |
| `total` | `pageHeaders` に入ってから返すまで。loader と、初めて開いたときの HTML を作る時間(SSR)を含む |
| `member` | グループのメンバーかの確認と、自分のグループの一覧を読む時間(D1) |
| `data` | その画面のデータを読む時間(D1)。リスト・料理・履歴・お店の画面だけ |

`member` と `data` は並べて同時に読む画面があるので、足しても `total` にはならない。ログインの確認(void/auth のセッションの読み込み)は loader より前に走るので、`total` に入らない。

DevTools の Network で要求を選び、Timing タブを開くと、下の方に Server Timing として出る。

## 待ち時間の分け方

ブラウザから見た待ち(TTFB: 要求を出してから返事の最初が届くまで)は、次のように分けられる。

```
TTFB = 通信の往復 + (Worker の起動 + ログインの確認) + total
```

- **通信の往復**: Worker を通らない静的ファイル(`/favicon.ico`)の TTFB で見積もる。
- **total**: Server-Timing の値。
- **Worker の起動 + ログインの確認**: `TTFB - total - 通信の往復` で見積もる。往復の見積もりはぶれるので、数 ms の差や負の値は誤差として読む。

どれが大きいかで、直す場所が変わる。

| 大きいもの | 直す場所の候補 |
| --- | --- |
| 通信の往復 | 減らせない。先読み(PR #89)で隠す |
| Worker の起動 + ログインの確認 | ログインの確認で D1 を読まないようにする(Better Auth の cookie cache)。使えるかは未確認 |
| `member` / `data` | D1 の読み方を変える。読み取りレプリカ、クエリを減らす |
| `total` だけ大きい(`member` と `data` は小さい) | HTML を作る時間(SSR)。初めて開いたときだけ |

## 手順

1. Mac の Chrome で本番(<https://kakomu.develop-environment.workers.dev>)にログインし、グループの画面を開く。スマホの回線に近づけるなら、DevTools で端末を iPhone にし、回線を「Fast 4G」にする。
2. タブを何度か行き来する。30秒より前に開いたタブを押すと、先読みが切れていてサーバーに取りに行く。
3. DevTools の Console に、下のスニペットを貼って実行する。

```js
(async () => {
  const ms = (v) => Math.round(v);
  // Worker を通らない静的ファイルで、通信の往復を見積もる。
  const t0 = performance.now();
  await fetch(`/favicon.ico?rtt=${Date.now()}`, { cache: "no-store" });
  const rtt = ms(performance.now() - t0);
  const rows = [...performance.getEntriesByType("navigation"), ...performance.getEntriesByType("resource")]
    .filter((e) => e.serverTiming?.some((t) => t.name === "total"))
    .map((e) => {
      const st = Object.fromEntries(e.serverTiming.map((t) => [t.name, ms(t.duration)]));
      const ttfb = ms(e.responseStart - (e.requestStart || e.startTime));
      return {
        page: new URL(e.name).pathname.replace(/^\/g\/[^/]+/, "/g/…"),
        kind: e.entryType === "navigation" ? "開いた時" : "遷移・先読み",
        ttfb,
        total: st.total,
        member: st.member ?? "",
        data: st.data ?? "",
        "起動+ログイン確認": ttfb - st.total - rtt,
      };
    });
  console.log("通信の往復(静的ファイル):", rtt, "ms");
  console.table(rows);
})();
```

`開いた時` の行がアプリを開いたとき(HTML)、`遷移・先読み` の行が画面の中の遷移と先読み(JSON)。同じ画面を何回か測り、中央値を見る。

## 気をつけること

- 開発サーバー(`pnpm dev`)は D1 が手元にあり、モジュールを1つずつ読むので、本番とは数字が大きく違う。速さの判断は本番で測った値で行う。
- ブラウザが記録する要求の数には上限があり(既定 250 件)、開発サーバーではすぐ埋まる。表に行が出ないときは、ページを読み直してから測る。
- Workers の CPU の時間の計り方の都合で、`total` などは D1 を待っている間しか進まないことがある。計算だけの処理の時間は小さく出る。
