-- NEW PRODUCT 078 — 企画スプシからカルテへの写し（FR-332 段階2・ADR-169）。
-- 石原さん 11/30: 対応表の案どおり・発売済まで毎朝＋カルテのボタン。
-- **NP で手で直した欄は上書きしない。**そのために「前回こちらが写した値」の指紋を欄ごとに持つ

-- 欄ごとの「前回写した値」の指紋（sha256 の頭16桁）。いまのカルテの値がこれと違えば、人が直したとみなして写さない
CREATE TABLE IF NOT EXISTS plan_sheet_field (
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  field      TEXT NOT NULL,          -- project:summary / section:C.target など
  digest     TEXT NOT NULL,
  synced_at  TEXT NOT NULL,
  PRIMARY KEY (project_id, field)
);

-- 回ごとの記録（画面に「最後に取り込んだ日時・結果」を出す）
CREATE TABLE IF NOT EXISTS plan_sheet_run (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  ran_at     TEXT NOT NULL,
  ran_by     TEXT NOT NULL,          -- daily（毎朝）か、ボタンを押した人
  ok         INTEGER NOT NULL,
  title      TEXT,                   -- スプシの題名
  message    TEXT,                   -- 読めなかった理由など
  detail     TEXT                    -- JSON: written / kept / empty / notes
);
CREATE INDEX IF NOT EXISTS idx_plan_sheet_run ON plan_sheet_run (project_id, id);
