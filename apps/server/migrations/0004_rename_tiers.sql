-- 套餐改名：Go → Plus，Plus → Pro，Max → Ultra。
-- 先挪到临时值，避免旧 plus 被新 plus 覆盖。

UPDATE billing_orders SET plan = '__tmp_pro'   WHERE plan = 'plus';
UPDATE billing_orders SET plan = '__tmp_plus'  WHERE plan = 'go';
UPDATE billing_orders SET plan = 'ultra'       WHERE plan = 'max';
UPDATE billing_orders SET plan = 'plus'        WHERE plan = '__tmp_plus';
UPDATE billing_orders SET plan = 'pro'         WHERE plan = '__tmp_pro';

UPDATE billing_entitlements SET plan = '__tmp_pro'  WHERE plan = 'plus';
UPDATE billing_entitlements SET plan = '__tmp_plus' WHERE plan = 'go';
UPDATE billing_entitlements SET plan = 'ultra'      WHERE plan = 'max';
UPDATE billing_entitlements SET plan = 'plus'       WHERE plan = '__tmp_plus';
UPDATE billing_entitlements SET plan = 'pro'        WHERE plan = '__tmp_pro';
