#!/bin/bash
# 定額プランの長期トークン（claude setup-token で作ったもの）を NP に保存する（ADR-175）。
# **トークンは画面に出さない**（貼っても表示されない）。発行日 ISSUED に今日の日付を残し、期限（1年）を数えられるようにする。
#   sudo -u newproduct /opt/newproduct/deploy/set-claude-token.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$DIR/config/claude-oauth.env"
umask 077
read -rsp "トークンを貼って Enter（表示されません）: " T
echo
T="$(printf '%s' "$T" | tr -d '[:space:]')"
case "$T" in
  sk-ant-oat*) ;;
  *) echo "✗ 長期トークンの形ではありません（sk-ant-oat で始まるはず）。保存していません" >&2; exit 1 ;;
esac
TMP="$(mktemp "$DIR/config/.claude-oauth.XXXXXX")"
printf 'CLAUDE_CODE_OAUTH_TOKEN=%s\nISSUED=%s\n' "$T" "$(date +%F)" > "$TMP"
chmod 600 "$TMP"
mv -f "$TMP" "$OUT"
unset T
echo "✓ 保存しました（${OUT}・発行日 $(date +%F)・期限はその1年後）"
