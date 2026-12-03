# ADR 0002: メールは Void の sendEmail ではなく Resend の API で送る

- 日付: 2026-12-03
- ステータス: Accepted

## 背景

Void には `void/email` の `sendEmail` がある。KAKOMU が送るのは、ログインのコード(誰にでも送る)だけ。

## 確かめたこと(2026-12-03)

- `sendEmail` は Cloudflare の `send_email` バインディングで送る。登録して確認を済ませた宛先にしか届かない。任意の宛先に送るには、Void のプラットフォームで独自ドメインを登録するか、自分の Cloudflare アカウントで Workers Paid を使うか、ほかのメールの事業者を呼ぶ(`node_modules/void/docs/guide/email/sending.md`)。
- KAKOMU は自分の Cloudflare アカウントに直接デプロイしている(`.github/workflows/void-deploy.yml` の `--platform cloudflare`)。Workers は Free で動かす。
- Cloudflare Email Service の公式ページ(2026-11-24 更新)にも、次のとおり書かれている。
  - Workers Free では「確認済みの宛先にしか送れない」。ほかの宛先に送るには Workers Paid が要る。
  - Workers Paid は月3,000通まで込みで、超えた分は1,000通あたり $0.35。
  - Email Sending は Beta。
  - 出典: [Email Service pricing](https://developers.cloudflare.com/email-service/platform/pricing/)、[Email Service limits](https://developers.cloudflare.com/email-service/platform/limits/)。
- ログインのコードは、はじめて来た人のアドレスにも送る。宛先ごとに先に確認リンクを押してもらう仕組みとは合わないので、Workers Free の Email Service では送れない。
- Resend の無料枠は1日100通・月3,000通(技術スタックのドキュメント)。

## 検討した案

| 案 | 月の費用 | 結論 |
|---|---|---|
| Resend | 0円 | 採用。月0円の前提(要件)を守れる |
| Workers Paid + Cloudflare Email Service(`sendEmail`) | 約5ドル(Workers Paid の額は技術スタックのドキュメントの値) | 不採用。Cloudflare だけで済み、ローカルでは Void の開発用の受信箱が使える利点はあるが、月0円ではなくなる。Beta でもある(2026-12-03 ユーザーと決めた) |

## 決定

ログインのコードは Resend の HTTP API(`POST https://api.resend.com/emails`)を `fetch` で呼んで送る。SDK は入れない。ローカルでは送らず、サーバーのログにコードを出す。

## 理由

1. Workers Free のまま、任意の宛先に送れる。
2. 送るのは1種類だけなので、`fetch` 1回の薄い関数で足りる。

## 見直すとき

- 1日100通に近づいたら、Resend Pro(月20ドル)と、Workers Paid(月5ドル)+ Cloudflare Email Service(`sendEmail`)の安いほうに替える(技術スタックのドキュメント)。送信は `src/server/email.ts` の1関数にまとめておき、差し替えをそこだけにする。
- ほかの理由で Workers Paid に上げるときも見直す。たとえば CPU 10ms に収まらない、`void/live` の Durable Objects が Free の枠を超える(P3-3 で測る)、といった場合。月の費用がすでに掛かっているなら、メールも Cloudflare に寄せて外部サービスを1つ減らす。
