#!/usr/bin/env python3
"""企画スプシ → カルテの毎朝の写し（FR-332 段階2・ADR-169）。

    python3 tools/plansheet_sync.py            # 何を写すか出すだけ（書かない）
    python3 tools/plansheet_sync.py --apply    # 写す（timer はこちら）

対象は企画スプシの URL があり、発売済・追跡中・中止でない案件。NP で手で直した欄は上書きしない。
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import plansheet_sync  # noqa: E402


def main() -> int:
    apply = "--apply" in sys.argv
    bad = 0
    for r in plansheet_sync.daily(apply=apply):
        if not r.get("ok"):
            bad += 1
            print(f"{r['project_id']}: 読めませんでした — {r.get('message')}")
            continue
        print(f"{r['project_id']}: 写す {len(r['written'])}（{'・'.join(plansheet_sync.label(f) for f in r['written']) or 'なし'}）"
              f"／NP で直してある {len(r['kept'])}／同じ {len(r['same'])}" + ("".join("／" + n for n in r["notes"])))
    if not apply:
        print("（書いていません。--apply で写します）")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
