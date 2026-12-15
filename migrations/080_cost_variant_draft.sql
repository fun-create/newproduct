-- NEW PRODUCT 080 — 試算原価をバリエーション別に持ち、企画スプシから下書きを作る（FR-351・ADR-178）。
-- 石原さん 12/15: バリエーションごとに原価と販売価格を持たせて粗利を見る形でよい。
-- 取り込み時に、企画スプシの⑤原材料・使用資材（原材料費合計・人件費）と⑥販売価格から、バリエーションごとの版の下書きを作る。
-- 人は「確認する」を押すだけ。**確認するまでは下書き**（ゲート・LP依頼書・モール依頼などの「いまの版」に使わない）
ALTER TABLE cost_version ADD COLUMN variant TEXT;          -- バリエーション名（project_variant.label）。NULL = 案件全体（これまでの版）
ALTER TABLE cost_version ADD COLUMN draft_source TEXT;     -- 下書きの出どころ（企画スプシ）。NULL = 人が作った版
ALTER TABLE cost_version ADD COLUMN confirmed_by TEXT;     -- 下書きを確認した人
ALTER TABLE cost_version ADD COLUMN confirmed_at TEXT;
