# Web Push(試作)

作成日: 2026-12-04

家族に「これ買ってきて」を通知で送る機能のうち、通知を届ける部分。この版は、Web Push が KAKOMU の構成(Void・Cloudflare Workers の無料枠)で動くかを確かめるための試作で、依頼の機能そのものはまだ無い。

## 目的と範囲

- 端末ごとに通知をオン・オフでき、サーバーからその人の全端末に通知を送れること。
- 試しの通知を自分に送れる(`POST /api/push/test`)。依頼の機能を作るときに消す。
- 置き場所は「グループの設定」の画面(`pages/g/[groupId]/members.vue`)。依頼の機能を作るときに、置き場所と文言を決め直す。

## 構成

| 役 | 場所 | 中身 |
|---|---|---|
| 送る | `src/server/push.ts` | `web-push` 3.6.7 の `sendNotification`。`nodejs_compat` の上で動く(Cloudflare の公式の例「Agents › Push notifications」と同じ形) |
| 宛先の保存 | `routes/api/push/subscription.ts` | GET で公開鍵、PUT で保存、DELETE で削除。どれもログインが要る |
| 受け取る | `public/sw.js` | `push` と `notificationclick` だけ。`fetch` は扱わない(先読みの設計とずれないため) |
| 画面 | `src/client/push.ts`・`src/client/components/PushSettings.vue` | 許可を頼むのは「通知をオンにする」を押したときだけ |

### 表 `push_subscription`

端末(ブラウザ)ごとに1行。グループにはぶら下げず、人にぶら下げる。

- `endpoint` は一意。同じ端末で別の人がオンにしたら、その人に付け替える。前の人の通知が届き続けないようにするため。
- 送ったときに配達サーバーが 404・410 を返したら、その行を消す。
- 人を消すと cascade で消える。
- 受け取る宛先は、知っている配達サーバー(FCM・Mozilla・Apple・Windows)の https の URL だけにする(`isPushEndpoint`)。サーバーは宛先に POST するので、任意の URL を受け取ると Worker を中継に使われる。送る前にも確かめ、外れた行は消す。この一覧に無いブラウザは通知をオンにできない。

### 鍵

- `VAPID_PUBLIC_KEY`・`VAPID_PRIVATE_KEY`・`VAPID_SUBJECT` を `void secret put` で置く。鍵は `npx web-push generate-vapid-keys` で作る。
- 3つとも任意。無ければ GET が 404 を返し、画面に通知の項目を出さない。置く前に `main` に入れても、デプロイは止まらない。
- 鍵を替えると、それまでの宛先はすべて使えなくなる(全員がオンにし直す)。

## 確かめたこと(2026-12-04、ローカル)

- `pnpm dev`(Cloudflare の Vite プラグイン。workerd で動く)で、暗号化・署名・送信まで動いた。偽の FCM の宛先に送ると、配達サーバーが断り、行が消えた。
- Playwright の Chromium で「通知をオンにする」→ FCM の宛先が取れ、試しの通知が Service Worker に届いて表示された。オフにすると宛先が消えた。
- Worker のバンドルは gzip で約1.0MB(Free の上限は3MB)。`web-push` の分は約50KB。
- `web-push` 4.0.0 は default export が無く、型定義(`@types/web-push`)が 3.x 向けのため、3.6.7 に固定した。

## まだ確かめていないこと

- **1通あたりの CPU 時間。** Free は1回の呼び出しで 10ms まで。ローカルでは測れないので、本番の Workers の指標(CPU time)で見る。足りなければ Queues で1通ずつに分ける(Free でも1日1万回)。
- **iPhone(ホーム画面に追加した KAKOMU)に届くか。** Apple の配達サーバーに `web-push` で送れるかは、実機で確かめる。
- 通知の中のボタン(「買う」など)が iOS で使えるか。

## 本番で試す手順

1. 鍵を作り、`void secret put` で3つを置く。
2. デプロイ後、Android か PC の Chrome と、ホーム画面に追加した iPhone で、「グループの設定」→「通知をオンにする」→「試しに通知を送る」。
3. Cloudflare のダッシュボードで、`/api/push/test` の CPU time を見る。

## 次

依頼の機能(品目を複数選ぶ → 家族を選んで送る → 受け取る → 買った・ありがとう)の設計を、このファイルに足す。
