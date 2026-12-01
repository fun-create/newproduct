#!/usr/bin/env python3
"""
G1（評価通過）は⑤資材リニューアルの案件には当てない（2026-12-01・ADR-170）。
既にある商品の資材の差し替えは、新しいアイデアの採点・重複チェックの対象ではない（石原さんの依頼・a82f）。
新機種（newmodel）が G1 を飛ばすのは前から。ほかの開発タイプは変わらない。
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))


class G1Material(unittest.TestCase):
    def setUp(self):
        fd, p = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.unlink(p)
        os.environ["NEWPRODUCT_DB"] = p
        self.dbfile = p
        from app import store
        store.close()
        from app import seed, gate, project
        seed.run()
        self.store, self.gate, self.project = store, gate, project

    def tearDown(self):
        self.store.close()
        for s in ("", "-wal", "-shm"):
            try:
                os.unlink(self.dbfile + s)
            except OSError:
                pass

    def g(self, name):
        return next(d for d in self.gate.defs() if d["gate"] == name)

    def test_g1_skips_material_and_newmodel_only(self):
        g1 = self.g("G1")
        self.assertFalse(self.gate.applies(g1, "material"))
        self.assertFalse(self.gate.applies(g1, "newmodel"))
        for ft in ("freecut", "webdeco", "meire", "pagerenew"):
            self.assertTrue(self.gate.applies(g1, ft), ft)
        self.assertTrue(self.gate.applies(self.g("G3"), "material"))     # G3・G4 は資材リニューアルにも当てる
        self.assertTrue(self.gate.applies(self.g("G4"), "material"))

    def test_material_project_next_gate_is_g2(self):
        pid = self.project.create("u", expand=False, internal_name="バッグの差し替え", flow_type="material")["id"]
        with self.store.tx() as c:
            c.execute("INSERT INTO gate_review (project_id,gate,result,approved_by,approved_at) VALUES (?,?,?,?,?)",
                      (pid, "G0", "通過", "masateru", "2026-11-27 15:07:00"))
        p = dict(self.store.one("SELECT * FROM project WHERE id=?", (pid,)))
        self.assertEqual(self.gate.next_gate(p)["gate"], "G2")


if __name__ == "__main__":
    unittest.main()
