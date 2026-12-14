#!/usr/bin/env python3
"""
ダッシュボードの「自分のやること」。

- 2026-10-06: 「自分の」＝ 担当者が自分 ＋ 担当の空いている自分の業務ロール。案件外の仕事も出す
- 2026-12-14 石原さんの依頼（FR-347・ADR-174）: 「今日やること」（今日が期限＋期限切れの未完）と
  「次の営業日にやること」（会社の営業日カレンダーで決めた次の営業日が期限）を、5件で切らずに全件・順位つきで。
  **絞り込みはタスクの画面と同じ**（未着手・着手だけ・保留中の案件は出さない）。
  並びは発売日の近い案件から、案件の中は期限の近い順（タスクの画面と同じ・FR-345）
"""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))


class MyWork(unittest.TestCase):
    def setUp(self):
        fd, p = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.unlink(p)
        os.environ["NEWPRODUCT_DB"] = p
        os.environ["NEWPRODUCT_TODAY"] = "2026-10-06"
        self.dbfile = p
        from app import store
        store.close()
        from app import seed, project, task
        seed.run()
        self.store, self.task, self.project = store, task, project
        self.pid = project.create("u", expand=False, internal_name="自分の検査", flow_type="meire",
                                  launch_date="2026-12-01")["id"]
        rows = [  # seq, title, role, assignee, due, status
            (1, "開発・期限切れ", "devdept", None, "2026-10-01", "未着手"),
            (2, "開発・今日", "devdept", None, "2026-10-06", "着手"),
            (3, "開発・次の営業日", "devdept", None, "2026-10-08", "未着手"),
            (4, "開発・完了", "devdept", None, "2026-10-02", "完了"),
            (5, "開発・保留", "devdept", None, "2026-10-02", "保留"),
            (6, "生産・今日", "prod", None, "2026-10-06", "未着手"),
            (7, "生産だが自分が担当", "prod", "dev", "2026-10-05", "未着手"),
        ]
        with store.tx() as c:
            for seq, title, role, who, due, st in rows:
                c.execute("INSERT INTO task (project_id,seq,title,role,assignee,due_on,status,created_at) "
                          "VALUES (?,?,?,?,?,?,?,?)", (self.pid, seq, title, role, who, due, st, "2026-10-01"))
            c.execute("INSERT OR IGNORE INTO role_member (role_code,user_id) VALUES ('devdept','dev')")
        nb = mock.patch.object(task, "next_business_day", return_value="2026-10-08")
        nb.start()
        self.addCleanup(nb.stop)

    def tearDown(self):
        self.store.close()
        for s in ("", "-wal", "-shm"):
            try:
                os.unlink(self.dbfile + s)
            except OSError:
                pass

    def _titles(self, who="dev", key="today"):
        return [t["title"] for t in self.task.dashboard(who)["my"][key]]

    def test_today_and_next_business_day(self):
        my = self.task.dashboard("dev")["my"]
        self.assertEqual([t["title"] for t in my["today"]], ["開発・期限切れ", "生産だが自分が担当", "開発・今日"],
                         "期限の早い順。完了・保留の進捗・他のロールは出さない")
        self.assertEqual([t["rank"] for t in my["today"]], [1, 2, 3])
        self.assertEqual(my["next_day"], "2026-10-08")
        self.assertEqual([t["title"] for t in my["next"]], ["開発・次の営業日"])
        self.assertEqual([t["by"] for t in my["today"]], ["ロール", "担当", "ロール"])
        self.assertTrue(my["today"][0]["overdue"])
        self.assertFalse(my["today"][2]["overdue"])
        self.assertEqual(my["roles"], ["商品開発部"])

    def test_not_cut_at_five(self):
        with self.store.tx() as c:
            for i in range(10):
                c.execute("INSERT INTO task (project_id,seq,title,role,due_on,status) VALUES (?,?,?,?,?,?)",
                          (self.pid, 100 + i, f"追加{i}", "devdept", "2026-10-06", "未着手"))
        self.assertEqual(len(self._titles()), 13, "5件で切らない")

    def test_held_project_is_hidden_like_task_tab(self):
        """保留中の案件のタスクは、タスクの画面と同じくダッシュボードにも出さない（12/14 の画面では保留の万年カレンダーが4件出ていた）。"""
        with self.store.tx() as c:
            c.execute("UPDATE project SET stage='保留' WHERE id=?", (self.pid,))
        my = self.task.dashboard("dev")["my"]
        self.assertEqual((my["today"], my["next"]), ([], []))
        self.assertEqual(my["counts"]["overdue"], 0)
        lst = self.task.listing("overdue+today", "project", mine="dev")
        self.assertEqual(lst["rows"], [], "タスクの画面と同じ")

    def test_priority_launch_date_then_due(self):
        """発売日の近い案件から。案件の中は期限の近い順。"""
        near = self.project.create("u", expand=False, internal_name="近い案件", flow_type="meire",
                                   launch_date="2026-11-01")["id"]
        with self.store.tx() as c:
            c.execute("INSERT INTO task (project_id,seq,title,role,due_on,status) VALUES (?,1,'近い・今日','devdept','2026-10-06','未着手')", (near,))
            c.execute("INSERT INTO task (project_id,seq,title,role,due_on,status) VALUES (?,2,'近い・期限切れ','devdept','2026-10-03','未着手')", (near,))
            c.execute("INSERT INTO work_item (kind,title,role,assignee,due_on,status,created_at) VALUES "
                      "('案件外','案件外・期限切れ',NULL,'dev','2026-09-30','未着手','2026-10-01')")
        self.assertEqual(self._titles(), ["近い・期限切れ", "近い・今日", "開発・期限切れ", "生産だが自分が担当", "開発・今日",
                                          "案件外・期限切れ"], "案件外の仕事は案件の後")
        # タスクの画面も同じ順（案件ごと）
        rows = self.task.listing("overdue+today", "project", mine="dev")["rows"]
        self.assertEqual([r["title"] for r in rows], ["近い・期限切れ", "近い・今日", "開発・期限切れ", "生産だが自分が担当", "開発・今日"])
        self.assertEqual(rows[0]["launch_date"], "2026-11-01")

    def test_task_list_groups_undated_and_unlinked_last(self):
        nodate = self.project.create("u", expand=False, internal_name="未定の案件", flow_type="meire")["id"]
        with self.store.tx() as c:
            c.execute("INSERT INTO task (project_id,seq,title,role,due_on,status) VALUES (?,1,'未定・期限切れ','devdept','2026-09-01','未着手')", (nodate,))
            c.execute("INSERT INTO task (project_id,seq,title,role,due_on,status) VALUES (?,9,'自分・期限なし','devdept',NULL,'未着手')", (self.pid,))
        rows = self.task.listing("all", "project")["rows"]
        pids = [r["project_id"] for r in rows]
        self.assertEqual(pids[-1], nodate, "発売日の決まっていない案件は一番下")
        mine = [r["title"] for r in rows if r["project_id"] == self.pid]
        self.assertEqual(mine[-1], "自分・期限なし", "期限なしは案件の中の最後")
        # 案件のまとまりが途中で割れない
        seen, prev = [], None
        for p in pids:
            if p != prev:
                self.assertNotIn(p, seen); seen.append(p); prev = p

    def test_assigned_to_someone_else_leaves_my_list(self):
        with self.store.tx() as c:
            c.execute("INSERT OR IGNORE INTO role_member (role_code,user_id) VALUES ('devdept','dev2')")
            c.execute("UPDATE task SET assignee='dev2' WHERE project_id=? AND seq=1", (self.pid,))
        self.assertNotIn("開発・期限切れ", self._titles())
        self.assertEqual(self.task.dashboard("dev")["my"]["counts"]["overdue"], 1, "生産だが自分が担当 の1件")
        self.assertIn("開発・期限切れ", self._titles("dev2"))

    def test_work_items_are_in_my_list(self):
        with self.store.tx() as c:
            c.execute("INSERT INTO work_item (kind,title,role,assignee,due_on,status,created_at) VALUES "
                      "('案件外','翌営業日のプラン作成',NULL,'dev','2026-10-08','未着手','2026-10-01'),"
                      "('案件外','人の仕事','devdept','dev2','2026-10-05','未着手','2026-10-01'),"
                      "('案件外','ロールの仕事','devdept',NULL,'2026-10-05','未着手','2026-10-01')")
        my = self.task.dashboard("dev")["my"]
        self.assertIn("ロールの仕事", [t["title"] for t in my["today"]])
        self.assertNotIn("人の仕事", [t["title"] for t in my["today"]])
        w = next(t for t in my["next"] if t["title"] == "翌営業日のプラン作成")
        self.assertEqual((w["kind"], w["project_id"], w["by"]), ("work", None, "担当"))
        self.assertEqual((my["counts"]["overdue"], my["counts"]["today"]), (3, 1))

    def test_next_day_unknown_is_said_not_guessed(self):
        from app import calfc
        with mock.patch.object(self.task, "next_business_day", side_effect=calfc.NotConnected("鍵がありません")):
            my = self.task.dashboard("dev")["my"]
        self.assertIsNone(my["next_day"])
        self.assertEqual(my["next"], [])
        self.assertIn("鍵がありません", my["next_why"])
        self.assertEqual(len(my["today"]), 3, "今日の分は出す")

    def test_no_roles_sees_only_assigned(self):
        my = self.task.dashboard("nobody")["my"]
        self.assertEqual((my["today"], my["next"]), ([], []))
        self.assertEqual(my["roles"], [])


class NextBusinessDay(unittest.TestCase):
    def test_skips_closed_days_by_calendar(self):
        import datetime as dt
        from app import task, calfc
        doc = {"closed": ["2026-10-10", "2026-10-11", "2026-10-12"], "covered": [{"from": "2026-10-01", "to": "2026-10-31"}]}
        with mock.patch.object(calfc, "fetch", return_value=doc):
            self.assertEqual(task.next_business_day(dt.date(2026, 10, 9)), "2026-10-13", "土日祝はカレンダーの休みで飛ばす")
            self.assertEqual(task.next_business_day(dt.date(2026, 10, 5)), "2026-10-06")
        with mock.patch.object(calfc, "fetch", return_value={"closed": [], "covered": []}):
            with self.assertRaises(calfc.NotConnected):
                task.next_business_day(dt.date(2026, 10, 5))


if __name__ == "__main__":
    unittest.main()
