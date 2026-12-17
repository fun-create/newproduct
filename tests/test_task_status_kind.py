#!/usr/bin/env python3
"""
案件詳細（カルテ）で進捗を変えても保存されない不具合の検査（2026-12-17 石原さん）。

原因: カルテのタスク表が `Object.assign({ kind: "task" }, t)` で保存先を作っており、
タスクの種類（kind＝「実作業」「予備」）が "task" を上書きしていた。サーバーは
`"task" if kind == "task" else "work_item"` で work_item に落とし、0行の更新のまま 200 を返していた。

見ているのは:
  - 知らない種類は断る（work_item に落とさない）。同じ番号の仕事もタスクも変わらない
  - 無い番号は「保存しました」にしない（LookupError → 404）
  - task ／ work ／ work_item は今までどおり通る（タスクタブ・カレンダーからの完了）
  - 担当・編集も同じ規則
  - 画面: カルテの表は保存先を "task" で渡す
"""
from __future__ import annotations

import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))


class StatusKind(unittest.TestCase):
    def setUp(self):
        fd, p = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        os.unlink(p)
        os.environ["NEWPRODUCT_DB"] = p
        self.dbfile = p
        from app import store
        store.close()
        from app import seed, project, task
        seed.run()
        self.store, self.m = store, task
        self.pid = project.create("u", expand=False, internal_name="進捗の検査", stage="開発中")["id"]
        with store.tx() as c:
            c.execute("INSERT INTO task (id,project_id,seq,title,role,status,kind,created_at) VALUES (5,?,1,'目標設定','admin','未着手','実作業',?)",
                      (self.pid, store.now_s()))
            c.execute("INSERT INTO task (id,project_id,seq,title,role,status,kind,created_at) VALUES (6,?,998,'予備時間','admin','未着手','予備',?)",
                      (self.pid, store.now_s()))
            # 同じ番号の仕事（誤って書き換わらないこと）
            c.execute("INSERT INTO work_item (id,kind,title,role,status,created_at) VALUES (5,'案件外','FBA','admin','未着手',?)", (store.now_s(),))

    def tearDown(self):
        self.store.close()
        for s in ("", "-wal", "-shm"):
            try:
                os.unlink(self.dbfile + s)
            except OSError:
                pass

    def st(self, table, i):
        return self.store.one(f"SELECT status FROM {table} WHERE id=?", (i,))["status"]

    def test_task_kind_value_is_refused(self):
        for bad in ("実作業", "予備", "%E5%AE%9F%E4%BD%9C%E6%A5%AD", "", "null"):
            with self.assertRaises(ValueError, msg=bad):
                self.m.set_status(bad, 5, "完了", "chieko")
        self.assertEqual(self.st("task", 5), "未着手")
        self.assertEqual(self.st("work_item", 5), "未着手", "同じ番号の仕事を書き換えない")

    def test_missing_row_is_not_saved(self):
        with self.assertRaises(LookupError):
            self.m.set_status("task", 999, "完了", "chieko")
        with self.assertRaises(LookupError):
            self.m.set_status("work", 999, "完了", "chieko")

    def test_task_saves_and_leaves_history(self):
        self.m.set_status("task", 5, "完了", "chieko")
        self.assertEqual(self.st("task", 5), "完了")
        self.assertEqual(self.st("work_item", 5), "未着手")
        r = self.store.one("SELECT changed_by, detail FROM project_revision WHERE project_id=? AND what='タスクの進捗'", (self.pid,))
        self.assertEqual(r["changed_by"], "chieko")
        self.assertEqual(r["detail"], "目標設定: 未着手 → 完了")

    def test_work_and_work_item_still_work(self):
        self.m.set_status("work_item", 5, "着手", "u")
        self.assertEqual(self.st("work_item", 5), "着手")
        self.m.set_status("work", 5, "完了", "u")
        self.assertEqual(self.st("work_item", 5), "完了")
        self.assertEqual(self.st("task", 5), "未着手")

    def test_assignee_and_edit_use_same_rule(self):
        with self.assertRaises(ValueError):
            self.m.set_assignee("実作業", 5, "", "u")
        with self.assertRaises(ValueError):
            self.m.update_task("予備", 5, {"title": "x"}, "u")
        self.assertEqual(self.store.one("SELECT title FROM work_item WHERE id=5")["title"], "FBA")

    def test_karte_table_passes_task_as_target(self):
        js = (BASE / "ui" / "app.js").read_text(encoding="utf-8")
        self.assertNotIn('Object.assign({ kind: "task" }, t)', js, "t.kind（実作業・予備）で上書きされる形")
        self.assertIn('statusForm(t, "task")', js)
        m = re.search(r"function statusForm\(t, kind\) \{\s*kind = kind \|\| t\.kind;", js)
        self.assertIsNotNone(m, "保存先は引数の kind を先に見る")
        self.assertIn('post("/api/tasks/" + kind + "/" + t.id + "/status"', js)


if __name__ == "__main__":
    unittest.main()
