CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Protected audit or grant'; END $$;
CREATE TRIGGER security_immutable BEFORE UPDATE ON security_events
 FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER seal_grant BEFORE UPDATE OR DELETE ON admin_bootstrap
 FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER seal_audit BEFORE UPDATE OR DELETE ON bootstrap_audit
 FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE FUNCTION seal_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
 SET search_path = pg_catalog, ddops_web AS $$
BEGIN
 INSERT INTO ddops_web.admin_bootstrap(scope,actor,at)
 VALUES (NEW.scope,NEW.id,(extract(epoch FROM clock_timestamp())*1000)::bigint)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER seal_first_admin AFTER INSERT OR UPDATE OF role,scope ON accounts
 FOR EACH ROW WHEN (NEW.role='admin') EXECUTE FUNCTION seal_admin();
