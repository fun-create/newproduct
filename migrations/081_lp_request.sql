-- NEW PRODUCT 081 — NP から WEB チームへ LP 依頼を出す（FR-352・ADR-179）。
-- 石原さん 12/15: 依頼は長島さとみさん・石嶺幸保さんの2人宛て。企画スプシの【LP依頼用】商品内容タブへのリンクと
-- ワイヤーフレームの URL が付いて届くように。タスクには本文の欄が無いので、依頼の中身とリンクはここに残し、カルテの LP依頼書に出す
CREATE TABLE IF NOT EXISTS lp_request (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id    TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  requested_by  TEXT NOT NULL,
  requested_at  TEXT NOT NULL,
  sheet_link    TEXT,                 -- 企画スプシの【LP依頼用】商品内容タブ
  wireframe_url TEXT,
  recipients    TEXT NOT NULL,        -- JSON: 宛先の利用者 ID
  task_ids      TEXT,                 -- JSON: 作ったタスクの id
  body          TEXT                  -- 依頼したときの LP依頼書（あとで見返せるように）
);
CREATE INDEX IF NOT EXISTS idx_lp_request ON lp_request (project_id, id);
INSERT OR IGNORE INTO setting (key, value, label, kind, unit, why)
  VALUES ('lp_request_to', 'satomi,yukiho', 'LP依頼の宛先（利用者 ID をカンマ区切り）', 'text', NULL,
          '2026-12-15 石原さん: WEBチームの長島さとみさん・石嶺幸保さん');
