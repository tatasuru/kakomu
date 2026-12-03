#!/usr/bin/env bash
# Claude Code の Stop フック。TS / Vue の変更が作業ツリーにあるとき、整形・lint(vp check)と型検査を通し、
# 失敗したら exit 2 で Claude の停止を止める(stderr の内容が Claude に返る)。
# 変更が無いターン(質問への回答など)では何もしない。1 ファイルごとの lint は claude-post-edit.sh が行う。
set -uo pipefail

cd "${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}" || exit 0

if ! git status --porcelain --untracked-files=all | grep -Eq '\.(ts|mts|vue)$'; then
  exit 0
fi

fail() {
  {
    echo "$1 が失敗しています。修正してから終了してください。"
    echo "$2" | tail -n 60
  } >&2
  exit 2
}

output=$(mise exec -- pnpm check 2>&1) || fail "pnpm check(整形・lint。整形は pnpm check --fix で直る)" "$output"
output=$(mise exec -- pnpm typecheck 2>&1) || fail "pnpm typecheck" "$output"
exit 0
