#!/usr/bin/env python3
"""
帯の「アプリ一覧」の中身を、カレンダーアプリ（calfc）から中継する（2026-12-06 十文字さん依頼・FR-344・ADR-173）。

**一覧を作るのはカレンダー。ここは中継するだけ。**アプリ名・住所・絵をここに書き写さない
（アプリを足した日に食い違う）。手順書: calendar-for-fun-create/docs/2026-12-06_アプリ一覧の部品_導入手順.md

`GET http://127.0.0.1:8790/api/svc/my-apps?user=<NEW PRODUCT のログインID>`
`Authorization: Bearer <config/calfc_token>`（休業日と同じ鍵。カレンダー側で my-apps の道を足し済み）
→ `{"apps": [{key,label,url,icon,mark,sure}], "error": "", "notes": []}`

- **本人のIDはセッションから取る。**要求に載せさせない（server.py が uid を渡す）
- **ループバックへ直接。**Caddy を通すと転送ヘッダが付いて 403 になる
- 待つのは 3秒まで
- **つながらないときも 200 で `{"apps": [], "error": "カレンダーに接続できません（…）"}`。**
  空だけ返すと「使えるアプリが無い」に見える
- 開いているアプリ（NEW PRODUCT）を外すのはカレンダー（鍵の名前で外す）。引数で渡さない
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request

from app import calfc

API = os.environ.get("NEWPRODUCT_CALFC_MYAPPS_API") or "http://127.0.0.1:8790/api/svc/my-apps"
TIMEOUT = 3
ACTOR = "newproduct/my-apps"     # **ASCII のみ**（calfc.py の注意と同じ）


def _fail(why: str) -> dict:
    return {"apps": [], "error": f"カレンダーに接続できません（{why}）", "notes": []}


def fetch(user: str, opener=None) -> dict:
    """本人が使えるアプリの一覧。**例外を投げない**（失敗は error に入れて返す）。"""
    if not user:
        return _fail("ログインIDがありません")
    try:
        tok = calfc._token()
    except calfc.NotConnected:
        return _fail("鍵がありません")
    url = f"{API}?{urllib.parse.urlencode({'user': user})}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {tok}", "X-Actor": ACTOR,
                                               "Accept": "application/json"})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=TIMEOUT) as r:
            doc = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return _fail(f"{e.code} が返りました")
    except (OSError, UnicodeError) as e:
        return _fail("応答がありません" if "timed out" in str(e) else "つながりません")
    except ValueError:
        return _fail("返事を読めません")
    if not isinstance(doc, dict) or not isinstance(doc.get("apps"), list):
        return _fail("返事の形が違います")
    # 返事はそのまま返す。足りない鍵だけ埋める（部品が error・notes を前提にする）
    doc.setdefault("error", "")
    doc.setdefault("notes", [])
    return doc
