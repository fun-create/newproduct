#!/usr/bin/env python3
"""
帯の「アプリ一覧」（FR-344・ADR-173）。

    python3 -m unittest tests.test_fc_apps -v

1. 写した部品（ui/assets/fc-apps.js・.css）が `_upstream.json` の指紋のまま（**写した先で直していない**）
2. 上流（カレンダー）が変わっていないか。上流が読めない環境では skip（探した場所を言う）
3. 帯に印があり、CSS の読み込み順が app-shell → fc-apps → np
4. 中継（app/myapps.py）: 本人のIDとループバック・3秒・失敗も error 入りで返す
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

BASE = Path(__file__).resolve().parent.parent
MAN = json.loads((BASE / "_upstream.json").read_text(encoding="utf-8"))["fc_apps"]
UP_CANDIDATES = [p for p in (os.environ.get("NEWPRODUCT_FCAPPS_UPSTREAM_DIR", "").strip(),
                             MAN["upstream"],
                             str(Path.home() / "Desktop/Claudcode/calendar-for-fun-create/ui")) if p]


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


class CopyTest(unittest.TestCase):
    def test_local_copy_untouched(self):
        """**skip しない。**写した部品が記録した指紋のまま。"""
        self.assertEqual(len(MAN["files"]), 2)
        for rel, h in MAN["files"].items():
            self.assertEqual(sha(BASE / rel), h,
                             f"{rel} が写したときから変わっています。**ここで直さない**（カレンダーのセッションへ）")

    def test_upstream_unchanged(self):
        for d in UP_CANDIDATES:
            if (Path(d) / "fc-apps.js").is_file():
                break
        else:
            self.skipTest(f"上流が読めないので検査していません（探した場所: {UP_CANDIDATES}）")
        for rel, h in MAN["files"].items():
            p = Path(d) / Path(rel).name
            self.assertEqual(sha(p), h, f"上流 {p} が変わっています。写し直して _upstream.json の指紋を更新する")


class ShellTest(unittest.TestCase):
    html = (BASE / "ui" / "index.html").read_text(encoding="utf-8")

    def test_button_in_bar(self):
        bar = self.html.split('<header class="fca-bar">', 1)[1].split("</header>", 1)[0]
        self.assertIn('id="fc-apps-btn" class="fcapps-btn"', bar)
        # ログアウト・ユーザー名より左
        self.assertLess(bar.index("fc-apps-btn"), bar.index("fca-user"))

    def test_css_order(self):
        i = [self.html.index(f"/assets/{n}") for n in ("app-shell.css", "fc-apps.css", "np.css")]
        self.assertEqual(i, sorted(i), "読み込み順は app-shell → fc-apps → np")

    def test_mounted(self):
        self.assertRegex(self.html, r'<script src="/assets/fc-apps\.js\?v=\{V\}"></script>\s*'
                                    r'<script>FCApps\.mount\(\{ button: "#fc-apps-btn", src: "/api/my-apps" \}\);</script>')

    def test_narrow_bar_one_line(self):
        """420px 以下で帯の右側の字を折らない（360px で「設/定」と折れていた・ADR-173）。部品の CSS は直さない"""
        css = (BASE / "ui" / "assets" / "np.css").read_text(encoding="utf-8")
        m = re.search(r"@media \(max-width: 420px\) \{\s*\.fca-who \{[^}]*\}\s*\.fca-who > \* \{ white-space: nowrap; flex: none; \}", css)
        self.assertTrue(m, "np.css の 420px 以下の帯の右側の規則")
        self.assertIn('<span class="np-todo-t">やること</span>', self.html)
        self.assertIn("#np-todo .np-todo-t { position: absolute;", css)

    def test_server_route(self):
        src = (BASE / "server.py").read_text(encoding="utf-8")
        m = re.search(r'if parts == \["my-apps"\] and method == "GET":\s*\n\s*return self\.sendj\(200, myapps_m\.fetch\(uid\)\)', src)
        self.assertTrue(m, "/api/my-apps は本人の uid で中継し、200 で返す")
        # ログインの関門の内側（app_api の中）
        self.assertGreater(m.start(), src.index("def app_api("))


class _Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class RelayTest(unittest.TestCase):
    def setUp(self):
        from app import myapps
        self.m = myapps
        p = mock.patch("app.calfc._token", return_value="T")
        p.start()
        self.addCleanup(p.stop)

    def test_passthrough(self):
        seen = {}
        doc = {"apps": [{"key": "lpscope", "label": "LP SCOPE", "url": "https://x/", "icon": "", "mark": "LP", "sure": True}]}

        def op(req, timeout):
            seen["url"], seen["timeout"] = req.full_url, timeout
            seen["auth"], seen["actor"] = req.get_header("Authorization"), req.get_header("X-actor")
            return _Resp(json.dumps(doc).encode())
        out = self.m.fetch("masateru", opener=op)
        self.assertEqual(out["apps"], doc["apps"])
        self.assertEqual((out["error"], out["notes"]), ("", []))
        self.assertEqual(seen["url"], "http://127.0.0.1:8790/api/svc/my-apps?user=masateru")
        self.assertEqual(seen["timeout"], 3)
        self.assertEqual(seen["auth"], "Bearer T")
        self.assertTrue(seen["actor"].isascii())

    def test_failures_carry_error(self):
        def http(req, timeout):
            raise urllib.error.HTTPError(req.full_url, 403, "x", {}, None)

        def down(req, timeout):
            raise urllib.error.URLError(ConnectionRefusedError())

        def junk(req, timeout):
            return _Resp(b"<html>")
        for op in (http, down, junk):
            out = self.m.fetch("masateru", opener=op)
            self.assertEqual(out["apps"], [])
            self.assertTrue(out["error"].startswith("カレンダーに接続できません"), out)
        self.assertIn("403", self.m.fetch("masateru", opener=http)["error"])

    def test_no_token_no_user(self):
        from app import calfc
        with mock.patch("app.calfc._token", side_effect=calfc.NotConnected("x")):
            self.assertIn("鍵がありません", self.m.fetch("masateru")["error"])
        self.assertIn("ログインID", self.m.fetch("")["error"])


if __name__ == "__main__":
    unittest.main()
