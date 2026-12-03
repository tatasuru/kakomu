#!/usr/bin/env bash
# Claude Code の PostToolUse フック(Edit / Write の後)。編集したファイルだけを oxlint にかけ、
# 違反があれば exit 2 で Claude に返す(stderr の内容が Claude に届く。編集は取り消されない)。
# 整形と型検査は Stop フック(claude-stop-check.sh)が行う。
set -uo pipefail

root="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel)}"
file=$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("file_path",""))' 2>/dev/null)

case "$file" in
  *.ts | *.mts | *.vue) ;;
  *) exit 0 ;;
esac
case "$file" in
  */node_modules/* | */.void/* | */.wrangler/* | */dist/*) exit 0 ;;
esac
[ -f "$file" ] || exit 0

if ! output=$(cd "$root" && mise exec -- pnpm exec vp lint --deny-warnings "$file" 2>&1); then
  {
    echo "oxlint の違反があります。このファイルを直してから先に進んでください: ${file#"$root"/}"
    echo "$output" | tail -n 40
  } >&2
  exit 2
fi
exit 0
