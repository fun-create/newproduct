#!/usr/bin/env python3
"""
石原さん 12/15 の回答（ADR-178・ADR-179）。

- 試算原価をバリエーションごとに持つ。取り込みのたびに、⑤原材料・使用資材の原材料費合計（税込→税抜）と人件費、
  ⑥販売価格の上の表（商品バリエーション（仮名）の行の販売価格(本店)（税抜））から下書きを作る
- 下書きは「確認する」まで、ゲート・LP依頼書の価格に使わない。確認した版は書き換えない（変わったら新しい下書き）
- LP 依頼: 宛先（長島さん・石嶺さん）に1本ずつタスクを作り、企画スプシの【LP依頼用】商品内容タブとワイヤーフレームのリンクを残す
"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_plansheet_v2 import _Base, v2  # noqa: E402


def with_price(data, prices=(("小", "¥1,800"), ("大", "¥2,500"))):
    title, tabs, extra = data
    pr = tabs["⑥販売価格"]
    pr[3][1] = "商品バリエーション（仮名）"; pr[3][2] = "原価\n（税込）"; pr[3][5] = "販売価格(本店)\n（税抜）"; pr[3][6] = "販売価格(本店)\n（税込）"
    pr[4][2] = "原材料費\n（税込）"; pr[4][3] = "人件費"
    for i, (n, p) in enumerate(prices):
        pr[5 + i][1] = n; pr[5 + i][5] = p
    return title, tabs, extra


class CostDraft(_Base):
    def versions(self, variant):
        return self.store.q("SELECT * FROM cost_version WHERE project_id=? AND variant IS ? ORDER BY version", (self.pid, variant))

    def lines(self, vid):
        return [(x["part"], x["unit_price"]) for x in self.store.q("SELECT * FROM cost_line WHERE version_id=? ORDER BY seq", (vid,))]

    def test_draft_per_variant(self):
        r = self.m.sync(self.pid, "u", data=with_price(v2()))
        self.assertEqual(r["cost_drafts"], ["小", "大"])
        s = self.versions("小")
        self.assertEqual(len(s), 1)
        self.assertEqual(s[0]["draft_source"], "企画スプシ")
        self.assertEqual(s[0]["price_ex_tax"], 1800)
        self.assertEqual(self.lines(s[0]["id"]), [("本体", round(150 / 1.1, 2)), ("工数", 200)])   # 税込→税抜・人件費は工数
        from app import cost
        t = cost.totals(dict(s[0]), self.store.rows(self.store.q("SELECT * FROM cost_line WHERE version_id=?", (s[0]["id"],))))
        self.assertAlmostEqual(t["gross"]["yen"], 1800 - round(150 / 1.1, 2), places=2)     # 工数は粗利から引かない
        self.assertEqual(self.versions("大")[0]["price_ex_tax"], 2500)

    def test_draft_not_used_until_confirmed(self):
        from app import cost, lpreq
        self.m.sync(self.pid, "u", data=with_price(v2()))
        self.assertIsNone(cost.current(self.pid))
        ok, why = cost.gate_state(self.pid)
        self.assertFalse(ok)
        self.assertIn("下書き", why)
        self.assertNotIn("1,800円", lpreq.build(self.pid)["text"])
        vid = self.versions("小")[0]["id"]
        cost.confirm(self.pid, vid, "u")
        self.assertEqual(cost.current(self.pid)["id"], vid)
        self.assertTrue(cost.gate_state(self.pid)[0])
        self.assertIn("小: 1,800円（税抜）", lpreq.build(self.pid)["text"])

    def test_same_values_make_nothing_and_changes_rebuild_draft(self):
        from app import cost
        self.m.sync(self.pid, "u", data=with_price(v2()))
        r = self.m.sync(self.pid, "u", data=with_price(v2()))
        self.assertEqual(r["cost_drafts"], [])                              # 変わっていなければ作らない
        d = with_price(v2(), prices=(("小", "¥1,900"), ("大", "¥2,500")))
        r = self.m.sync(self.pid, "u", data=d)
        self.assertEqual(r["cost_drafts"], ["小"])
        self.assertEqual(len(self.versions("小")), 1)                       # 確認前の下書きは作り直す（積まない）
        self.assertEqual(self.versions("小")[0]["price_ex_tax"], 1900)
        cost.confirm(self.pid, self.versions("小")[0]["id"], "u")
        d = with_price(v2(), prices=(("小", "¥2,000"), ("大", "¥2,500")))
        self.m.sync(self.pid, "u", data=d)
        s = self.versions("小")
        self.assertEqual(len(s), 2)                                         # 確認した版は書き換えず、新しい下書き
        self.assertEqual(s[0]["price_ex_tax"], 1900)
        self.assertEqual(s[1]["price_ex_tax"], 2000)
        self.assertIsNone(s[1]["confirmed_at"])

    def test_human_version_per_variant(self):
        from app import cost
        self.m.sync(self.pid, "u", data=with_price(v2()))
        r = cost.new_version(self.pid, {"variant": "大"}, "u")
        o = cost.overview(self.pid, "u")
        latest = {(v["variant"], v["version"]): v["latest"] for v in o["versions"]}
        self.assertTrue(latest[("大", 3)])
        self.assertFalse(latest[("大", 2)])
        self.assertTrue(latest[("小", 1)])                                  # 他のバリエーションの最新は最新のまま
        self.assertEqual(o["variants"], ["小", "大"])
        with self.assertRaises(ValueError):
            cost.new_version(self.pid, {"variant": "無いもの"}, "u")


class LpRequest(_Base):
    def setUp(self):
        super().setUp()
        import auth
        self.users = mock.patch.object(auth, "users", return_value=[
            {"user_id": "satomi", "name": "長島 さとみ"}, {"user_id": "yukiho", "name": "石嶺 幸保"}, {"user_id": "u", "name": "u"}])
        self.users.start()
        from app import gsheet
        self.gids = mock.patch.object(gsheet, "sheet_ids", return_value={"【LP依頼用】商品内容": 12345})
        self.gids.start()

    def tearDown(self):
        mock.patch.stopall()
        super().tearDown()

    def test_send_to_web_team(self):
        from app import lpreq
        self.project.save_section(self.pid, "F.wireframe", "ワイヤーはこちら https://example.com/wf/1 です", "u")
        b = lpreq.build(self.pid)
        self.assertTrue(b["sheet_link"].endswith("/edit#gid=12345"))
        self.assertEqual(b["wireframe_url"], "https://example.com/wf/1")
        self.assertNotIn("【対応確認】", b["text"])
        r = lpreq.send(self.pid, "u")
        self.assertEqual(r["to"], ["長島 さとみ", "石嶺 幸保"])
        ts = self.store.q("SELECT assignee, due_on, origin, status FROM task WHERE id IN (?,?) ORDER BY id", tuple(r["task_ids"]))
        self.assertEqual([t["assignee"] for t in ts], ["satomi", "yukiho"])
        self.assertTrue(all(t["origin"].startswith("lpreq:") and t["status"] == "未着手" and t["due_on"] > "2026-12-15" for t in ts))
        q = lpreq.requests(self.pid)[0]
        self.assertEqual(q["recipients"], ["satomi", "yukiho"])
        self.assertEqual(q["wireframe_url"], "https://example.com/wf/1")
        self.assertIn("gid=12345", q["sheet_link"])
        self.assertEqual(self.project.detail(self.pid, "u")["lp_requests"][0]["id"], q["id"])
        r2 = lpreq.send(self.pid, "u")                                      # 2回目も出せる（依頼ごとに別のタスク）
        self.assertEqual(len(set(r["task_ids"] + r2["task_ids"])), 4)

    def test_unknown_recipient_refused(self):
        from app import lpreq
        self.store.ex("UPDATE setting SET value='satomi,nobody' WHERE key='lp_request_to'")
        self.store.conn().commit()
        with self.assertRaises(ValueError):
            lpreq.send(self.pid, "u")
        self.assertEqual(self.store.val("SELECT COUNT(*) FROM task WHERE origin LIKE 'lpreq:%'"), 0)

    def test_sheet_unreadable_falls_back_to_url(self):
        from app import gsheet, lpreq
        self.gids.stop()
        with mock.patch.object(gsheet, "sheet_ids", side_effect=gsheet.NotConnected("x")):
            self.assertEqual(lpreq.build(self.pid)["sheet_link"], "https://docs.google.com/spreadsheets/d/" + "x" * 30)


if __name__ == "__main__":
    unittest.main()
