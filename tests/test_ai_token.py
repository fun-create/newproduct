#!/usr/bin/env python3
"""
長期トークン（claude setup-token・1年）を優先する（ADR-175・2026-12-14）。

2026-12-14 は /login のログインが切れて月曜の週次レポートが止まった（11月に続き2回目）。
- config/claude-oauth.env の CLAUDE_CODE_OAUTH_TOKEN を claude に渡す（採点などの共通部分と週次レポートの両方）
- 発行日 ISSUED から期限（1年）を数え、30日前から注意。期限を過ぎたら渡さず /login に任せる
- 毎朝の点検（tools/ai_check.py）は、呼べない・期限30日以下で終了コード 1
- **トークンの値はどこにも出さない**
"""
from __future__ import annotations

import datetime as dt
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE))

SECRET = "sk-ant-oat01-TESTVALUE-not-real"


class Token(unittest.TestCase):
    def setUp(self):
        from app import ai_cli
        self.ai = ai_cli
        self.dir = tempfile.mkdtemp()
        self.tok = os.path.join(self.dir, "claude-oauth.env")
        self.login = os.path.join(self.dir, "credentials.json")
        for k, v in (("TOKEN_FILE", self.tok), ("LOGIN_FILE", self.login), ("CLAUDE_BIN", sys.executable)):
            self.addCleanup(setattr, ai_cli, k, getattr(ai_cli, k))
            setattr(ai_cli, k, v)
        os.environ["NEWPRODUCT_TODAY"] = "2026-12-14"
        self.addCleanup(os.environ.pop, "NEWPRODUCT_TODAY", None)

    def _write(self, issued="2026-12-14", tok=SECRET):
        with open(self.tok, "w") as f:
            f.write(f"CLAUDE_CODE_OAUTH_TOKEN={tok}\n" + (f"ISSUED={issued}\n" if issued else ""))

    def _run(self, captured):
        def runner(cmd, **kw):
            captured.update(kw["env"])
            return subprocess.CompletedProcess(cmd, 0, stdout=json.dumps({"result": "2", "is_error": False,
                                               "total_cost_usd": 0.001, "modelUsage": {"claude-opus-5-5": {}}}), stderr="")
        return runner

    def test_token_is_passed_and_counted(self):
        self._write("2026-12-14")
        c = self.ai.credential()
        self.assertEqual(c["kind"], "token")
        self.assertIn("2027-12-14", c["label"])
        self.assertIn("あと 365 日", c["label"])
        self.assertEqual(c["warn"], "")
        self.assertNotIn(SECRET, json.dumps(c, ensure_ascii=False), "値を画面に出さない")
        self.assertNotIn(SECRET, json.dumps(self.ai.preflight(), ensure_ascii=False))
        env = {}
        self.assertTrue(self.ai.ask("q", "s", runner=self._run(env))["ok"])
        self.assertEqual(env.get("CLAUDE_CODE_OAUTH_TOKEN"), SECRET, "claude に渡す")
        self.assertEqual(env["HOME"], self.ai.AI_HOME)
        self.assertFalse(self.ai.cost_is_real(), "定額プランなので目安")

    def test_warn_30_days_before(self):
        self._write("2025-12-31")          # 期限 2026-12-31 → あと 17 日
        c = self.ai.credential()
        self.assertEqual((c["kind"], c["days_left"]), ("token", 17))
        self.assertIn("あと 17 日", c["warn"])
        self.assertTrue(self.ai.preflight()["ok"], "まだ動く")
        self.assertIn("あと 17 日", self.ai.preflight()["warn"])

    def test_expired_token_falls_back_to_login(self):
        self._write("2025-12-01")          # 期限 2026-12-01 を過ぎた
        self.assertEqual(self.ai.auth_env(), {}, "期限切れは渡さない")
        open(self.login, "w").write("{}")
        c = self.ai.credential()
        self.assertEqual(c["kind"], "login")
        self.assertIn("期限が切れています", c["warn"])
        os.unlink(self.login)
        c = self.ai.credential()
        self.assertFalse(c["ok"])
        self.assertIn("期限が切れています", c["why"])

    def test_no_token_uses_login_with_warning(self):
        open(self.login, "w").write("{}")
        c = self.ai.credential()
        self.assertEqual((c["kind"], c["label"]), ("login", "定額プランのログイン"))
        self.assertIn("長期トークンが入っていません", c["warn"])
        self.assertEqual(self.ai.auth_env(), {})

    def test_no_issued_date_still_works_but_warns(self):
        self._write(issued=None)
        c = self.ai.credential()
        self.assertEqual(c["kind"], "token")
        self.assertIn("ISSUED", c["warn"])
        self.assertEqual(self.ai.auth_env(), {"CLAUDE_CODE_OAUTH_TOKEN": SECRET})

    def test_daily_check_exit_codes(self):
        sys.path.insert(0, str(BASE / "tools"))
        import ai_check
        self._write("2026-12-14")
        out = io.StringIO()
        with redirect_stdout(out):
            self.assertEqual(ai_check.main(runner=self._run({})), 0)
        self.assertNotIn(SECRET, out.getvalue())

        def broken(cmd, **kw):
            return subprocess.CompletedProcess(cmd, 0, stdout=json.dumps({"result": "OAuth session expired and could not be refreshed",
                                                                          "is_error": True}), stderr="")
        with redirect_stdout(io.StringIO()) as o:
            self.assertEqual(ai_check.main(runner=broken), 1, "呼べなければ失敗（見張りが拾う）")
        self.assertIn("setup-token", o.getvalue())
        self._write("2025-12-31")
        with redirect_stdout(io.StringIO()):
            self.assertEqual(ai_check.main(runner=self._run({})), 1, "期限30日以下は作り直しの合図")

    def test_skin_report_uses_same_reader(self):
        src = (BASE / "tools/skin_report/skin_report.py").read_text(encoding="utf-8")
        self.assertIn("**_auth_env()}", src)
        self.assertIn("ai_cli.auth_env()", src)

    def test_save_script_hides_value_and_records_date(self):
        sh = (BASE / "deploy/set-claude-token.sh").read_text(encoding="utf-8")
        self.assertIn("read -rsp", sh, "貼っても表示しない")
        self.assertIn("ISSUED=", sh)
        self.assertIn("umask 077", sh)
        gi = (BASE / ".gitignore").read_text(encoding="utf-8")
        self.assertIn("config/*.env", gi)
        self.assertIn("config/.claude-oauth.*", gi)

    def test_save_script_end_to_end(self):
        d = tempfile.mkdtemp()
        os.makedirs(os.path.join(d, "deploy")); os.makedirs(os.path.join(d, "config"))
        dst = os.path.join(d, "deploy", "set-claude-token.sh")
        Path(dst).write_text((BASE / "deploy/set-claude-token.sh").read_text(encoding="utf-8"), encoding="utf-8")
        r = subprocess.run(["bash", dst], input=SECRET + "\n", capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn(SECRET, r.stdout + r.stderr)
        f = os.path.join(d, "config", "claude-oauth.env")
        self.assertEqual(oct(os.stat(f).st_mode & 0o777), "0o600")
        body = Path(f).read_text()
        self.assertIn(f"CLAUDE_CODE_OAUTH_TOKEN={SECRET}\n", body)
        self.assertIn(f"ISSUED={dt.date.today().isoformat()}", body)
        r = subprocess.run(["bash", dst], input="not-a-token\n", capture_output=True, text=True, encoding="utf-8")
        self.assertEqual(r.returncode, 1, "形の違うものは保存しない")


if __name__ == "__main__":
    unittest.main()
