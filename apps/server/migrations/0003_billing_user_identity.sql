-- 订阅权益从「邮箱匹配」升级为「登录用户 ID 匹配」（Dodo metadata）。
-- 旧账号按 email 回填 e:<email>，保证升级后仍能查到既有权益。

ALTER TABLE billing_orders ADD COLUMN subject_key TEXT;
ALTER TABLE billing_orders ADD COLUMN plan TEXT;
ALTER TABLE billing_entitlements ADD COLUMN subject_key TEXT;

UPDATE billing_entitlements
SET subject_key = 'e:' || lower(email)
WHERE subject_key IS NULL AND email IS NOT NULL AND email <> '';

CREATE UNIQUE INDEX IF NOT EXISTS billing_entitlements_subject_key
  ON billing_entitlements(subject_key);
