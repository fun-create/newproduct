-- NEW PRODUCT 079 — 企画スプシで上書きする前のカルテの値（FR-349・ADR-176）。
-- 石原さん 12/15: 企画スプシが常に正。スプシに記載がある欄は、カルテで手で直していても上書きする。
-- 上書きした欄の「以前のカルテはこう書いてありました」を見られるように、上書き前の値をここに残す。
-- 残すのは、前回こちらが写した値と違っていた（人が書いた・写す前から入っていた）ときだけ。
-- こちらが前回写した値はスプシ側の履歴にあるので残さない
CREATE TABLE IF NOT EXISTS plan_sheet_prev (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id  TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
  field       TEXT NOT NULL,          -- project:summary / section:C.target など
  body        TEXT NOT NULL,          -- 上書きする前のカルテの値
  written_by  TEXT,                   -- その値を書いた人（project_section.updated_by・頭の欄は project.updated_by）
  replaced_at TEXT NOT NULL,
  ran_by      TEXT NOT NULL           -- daily（毎朝）か、ボタンを押した人
);
CREATE INDEX IF NOT EXISTS idx_plan_sheet_prev ON plan_sheet_prev (project_id, id);
