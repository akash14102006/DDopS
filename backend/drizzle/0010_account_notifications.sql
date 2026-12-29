CREATE TABLE account_notifications(
 actor TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
 login_email INTEGER NOT NULL CHECK(login_email IN (0,1))
);
