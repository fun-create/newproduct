"""Google スプレッドシートを読むだけの小さな口（FR-332 段階2・ADR-169）。

- 読み取りの鍵はサービスアカウント（2026-11-30 十文字さん: Auto GROWTH の funcreate-hub-reader を使う）。
  スプシはこのアドレスへ「閲覧」で共有してもらう。**書かない**（scope は spreadsheets.readonly）
- 鍵の場所は環境変数 NP_GSHEET_KEY、無ければ config/gsheet-service-account.json。**中身は表示しない・記録しない**
- 外部ライブラリは cryptography だけ（google-auth は入っていない）。JWT は自分で組む
"""
from __future__ import annotations

import base64
import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly"
BASE = Path(__file__).resolve().parent.parent
_tok: dict = {}


class NotConnected(RuntimeError):
    """鍵が無い・共有されていない・API が通らない。**推測で埋めない**ために、呼ぶ側で「読めなかった」と出す。"""


def key_path() -> Path:
    return Path(os.environ.get("NP_GSHEET_KEY") or (BASE / "config" / "gsheet-service-account.json"))


def client_email() -> str | None:
    try:
        return json.loads(key_path().read_text())["client_email"]
    except Exception:  # noqa: BLE001 鍵が無いときは None（画面に「つながっていない」と出す）
        return None


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def _token() -> str:
    if _tok.get("exp", 0) > time.time() + 60:
        return _tok["v"]
    try:
        k = json.loads(key_path().read_text())
    except FileNotFoundError:
        raise NotConnected("スプシを読む鍵がありません（設定の鍵ファイル）") from None
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    now = int(time.time())
    head = _b64(json.dumps({"alg": "RS256", "typ": "JWT"}).encode())
    body = _b64(json.dumps({"iss": k["client_email"], "scope": SCOPE, "aud": k["token_uri"],
                            "iat": now, "exp": now + 3600}).encode())
    pk = serialization.load_pem_private_key(k["private_key"].encode(), password=None)
    sig = _b64(pk.sign(f"{head}.{body}".encode(), padding.PKCS1v15(), hashes.SHA256()))
    data = urllib.parse.urlencode({"grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
                                   "assertion": f"{head}.{body}.{sig}"}).encode()
    try:
        r = json.loads(urllib.request.urlopen(urllib.request.Request(k["token_uri"], data=data), timeout=30).read())
    except urllib.error.HTTPError as e:
        raise NotConnected(f"鍵で入れませんでした（{e.code}）") from None
    _tok.update(v=r["access_token"], exp=now + int(r.get("expires_in", 3600)))
    return _tok["v"]


def _get(url: str) -> dict:
    req = urllib.request.Request(url, headers={"Authorization": "Bearer " + _token()})
    try:
        return json.loads(urllib.request.urlopen(req, timeout=60).read())
    except urllib.error.HTTPError as e:
        if e.code in (403, 404):
            raise NotConnected(f"このスプシを読めません（{e.code}）。{client_email() or 'NP の読み取り用アドレス'} へ閲覧で共有されているか確かめてください") from None
        raise NotConnected(f"スプシを読めませんでした（{e.code}）") from None


def sheet_titles(sid: str) -> list[str]:
    d = _get(f"https://sheets.googleapis.com/v4/spreadsheets/{urllib.parse.quote(sid)}?fields=properties.title,sheets.properties.title")
    return [s["properties"]["title"] for s in d.get("sheets", [])]


def sheet_ids(sid: str) -> dict[str, int]:
    """タブ名 → タブの番号（URL の #gid=）。"""
    d = _get(f"https://sheets.googleapis.com/v4/spreadsheets/{urllib.parse.quote(sid)}?fields=sheets.properties(title,sheetId)")
    return {s["properties"]["title"]: s["properties"]["sheetId"] for s in d.get("sheets", [])}


def title(sid: str) -> str:
    d = _get(f"https://sheets.googleapis.com/v4/spreadsheets/{urllib.parse.quote(sid)}?fields=properties.title")
    return d.get("properties", {}).get("title", "")


def values(sid: str, ranges: list[str]) -> dict[str, list[list[str]]]:
    """指定した範囲だけを読む（表示値）。**範囲は呼ぶ側が番地で決める**（④資材の下のログイン情報を読まないため）。"""
    q = "&".join("ranges=" + urllib.parse.quote(r) for r in ranges)
    d = _get(f"https://sheets.googleapis.com/v4/spreadsheets/{urllib.parse.quote(sid)}/values:batchGet?{q}&valueRenderOption=FORMATTED_VALUE")
    out = {}
    for r, vr in zip(ranges, d.get("valueRanges", [])):
        out[r] = vr.get("values", [])
    return out
