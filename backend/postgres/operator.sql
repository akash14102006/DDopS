-- Offline only. The deployment must never receive this role or its credentials.
BEGIN;
SET LOCAL search_path TO ddops_web;
GRANT USAGE ON SCHEMA ddops_web TO ddops_web_bootstrap;
GRANT SELECT ON installation,bootstrap_store,accounts,choices,admin_bootstrap TO ddops_web_bootstrap;
GRANT INSERT ON bootstrap_audit,security_events TO ddops_web_bootstrap;
GRANT USAGE ON SEQUENCE security_events_seq_seq TO ddops_web_bootstrap;
GRANT UPDATE(scope,role,pending_mfa,analytics,subject,revision,last_step) ON accounts TO ddops_web_bootstrap;
GRANT SELECT(actor,requested),UPDATE(requested) ON analytics_erasure TO ddops_web_bootstrap;
GRANT SELECT(actor,state,kind),UPDATE(state,ref) ON jobs TO ddops_web_bootstrap;
GRANT SELECT(actor),DELETE ON account_links,account_sessions,product_events TO ddops_web_bootstrap;
COMMIT;
