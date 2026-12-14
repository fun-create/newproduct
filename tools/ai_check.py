#!/usr/bin/env python3
"""
毎朝の AI の点検（ADR-175・2026-12-14）。

NP の AI（採点・新機種調査・名前案・週次レポートなど）が **実際に呼べるか** を、ごく小さな問い合わせ1回で確かめる。
2026-12-14 は /login のログインが7日使われないうちに切れ、月曜 8:00 の週次レポートが止まってから気づいた。
**失敗したら終了コード 1**（systemd の newproduct-ai-check.service が failed になり、Auto GROWTH の見張りが拾う）。

- 呼べない（ログイン切れ・トークン無効など）→ 1
- 長期トークンの期限まで 30 日以下 → 1（作り直しの合図。動いてはいる）
- 長期トークンが無く /login のログインで動いている → 0 だが注意を出す
値（トークン）はどこにも出さない。
"""
from __future__ import annotations

import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, BASE)

from app import ai_cli  # noqa: E402


def main(runner=None) -> int:
    cred = ai_cli.credential()
    print(f"資格情報: {cred['label']}")
    r = ai_cli.ask("1+1 は？ 数字だけで答えてください。", "数字だけを返す。", timeout=120, runner=runner)
    fail = False
    if r["ok"]:
        print(f"✓ 呼べました（{r['model']}・{r['duration_ms']} ms・目安 ${r['cost_usd']:.4f}）")
    else:
        print(f"✗ 呼べません: {r['error']}")
        print("  直し方: " + ai_cli.LOGIN_HOW.replace("\n", " ／ "))
        fail = True
    if cred.get("warn"):
        print(f"⚠ {cred['warn']}")
        dl = cred.get("days_left")
        if cred.get("kind") == "token" and dl is not None and dl <= ai_cli.TOKEN_WARN_DAYS:
            fail = True
    return 1 if fail else 0


if __name__ == "__main__":
    sys.exit(main())
