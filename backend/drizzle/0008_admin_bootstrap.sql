-- Keep the one-time grant closed even after session, account and audit retention.
CREATE TABLE bootstrap_store(id TEXT PRIMARY KEY);
INSERT INTO bootstrap_store VALUES(lower(hex(randomblob(16))));
CREATE TABLE admin_bootstrap(scope TEXT PRIMARY KEY, actor TEXT, at INTEGER NOT NULL);
INSERT OR IGNORE INTO admin_bootstrap
 SELECT scope,actor,at FROM security_events WHERE action IN ('bootstrap','transfer_to_admin')
 AND result='ok' AND scope IS NOT NULL AND at IS NOT NULL ORDER BY at;
INSERT OR IGNORE INTO admin_bootstrap
 SELECT scope,id,unixepoch('now')*1000 FROM accounts WHERE role='admin';
CREATE TRIGGER seal_first_admin AFTER INSERT ON accounts WHEN NEW.role='admin' BEGIN
 INSERT OR IGNORE INTO admin_bootstrap VALUES(NEW.scope,NEW.id,unixepoch('now')*1000);
END;
CREATE TRIGGER seal_admin_change AFTER UPDATE OF role,scope ON accounts WHEN NEW.role='admin' BEGIN
 INSERT OR IGNORE INTO admin_bootstrap VALUES(NEW.scope,NEW.id,unixepoch('now')*1000);
END;
CREATE TRIGGER keep_bootstrap BEFORE DELETE ON admin_bootstrap BEGIN SELECT RAISE(ABORT,'sealed'); END;
CREATE TRIGGER lock_bootstrap BEFORE UPDATE ON admin_bootstrap BEGIN SELECT RAISE(ABORT,'sealed'); END;

CREATE TABLE bootstrap_audit(
 request_id TEXT PRIMARY KEY, at INTEGER NOT NULL, operator TEXT NOT NULL, environment TEXT NOT NULL,
 actor TEXT NOT NULL, source TEXT NOT NULL, scope TEXT NOT NULL, result TEXT NOT NULL
);
CREATE TRIGGER lock_grant_log BEFORE UPDATE ON bootstrap_audit BEGIN SELECT RAISE(ABORT,'immutable'); END;
CREATE TRIGGER keep_grant_log BEFORE DELETE ON bootstrap_audit BEGIN SELECT RAISE(ABORT,'immutable'); END;
