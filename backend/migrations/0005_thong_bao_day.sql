-- 0005 (14/12/2026, KE_HOACH_THONG_BAO_THIEU_HANG.md Đợt 1)
-- (A) Web Push theo vai trò: mỗi thiết bị / trình duyệt đã bật thông báo = 1 dòng (endpoint là khoá tự nhiên).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id),
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_ok_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id);

-- (E3) Đối chiếu ticket Admin BH xoay vòng: lần đối chiếu gần nhất của ticket — mỗi lượt lấy ticket lâu chưa đối chiếu nhất trước,
-- để khi tồn > 50 ticket thì ticket mới vẫn tới lượt.
ALTER TABLE handover_tickets ADD COLUMN doi_chieu_luc TEXT;
