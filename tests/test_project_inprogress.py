#!/usr/bin/env python3
"""案件一覧の「進行中」（2026-12-01 石原さん・ADR-171）。G0 通過後〜発売前。起票・保留・中止・発売済み側は出さない。"""
from __future__ import annotations

import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

IN = ["評価済", "候補", "年間プラン採択", "コンセプト承認", "開発中", "生産確定"]
OUT = ["起票", "発売済", "追跡中", "評価完了", "保留", "中止"]


class InProgress(unittest.TestCase):
    def setUp(self):
        fd, p = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.unlink(p)
        os.environ["NEWPRODUCT_DB"] = p
        self.dbfile = p
        from app import store
        store.close()
        from app import seed, project
        seed.run()
        self.store, self.p = store, project
        self.by = {}
        for st in IN + OUT:
            pid = project.create("u", expand=False, internal_name="案件" + st, flow_type="meire")["id"]
            store.ex("UPDATE project SET stage=? WHERE id=?", (st, pid))
            self.by[st] = pid
        store.conn().commit()

    def tearDown(self):
        self.store.close()
        for s in ("", "-wal", "-shm"):
            try:
                os.unlink(self.dbfile + s)
            except OSError:
                pass

    def stages(self, st):
        return {r["stage"] for r in self.p.listing({"stage": st})["rows"]}

    def test_inprogress_is_g0_to_g5(self):
        self.assertEqual(self.stages("_inprogress"), set(IN))

    def test_other_presets_unchanged(self):
        self.assertEqual(self.stages("開発中"), {"開発中"})
        self.assertEqual(self.stages("_active"), set(IN) | {"起票", "保留", "中止"})
        self.assertEqual(self.stages("_launched"), {"発売済", "追跡中", "評価完了"})
        self.assertEqual(self.stages("_all"), set(IN + OUT))

    def test_every_stage_is_classified(self):
        # ステージが増えたら、進行中に入れるかどうかを決め直す
        self.assertEqual(set(self.p.STAGES), set(IN + OUT))
        self.assertEqual(set(self.p.IN_PROGRESS), set(IN))

    def test_screen_default_is_inprogress(self):
        js = (ROOT / "ui" / "app.js").read_text(encoding="utf-8")
        self.assertRegex(js, r'var STAGE_DEFAULT = "_inprogress";')
        self.assertIn('"進行中（既定）"', js)
        self.assertIn('{ code: "開発中", label: "開発中" }', js)


if __name__ == "__main__":
    unittest.main()
