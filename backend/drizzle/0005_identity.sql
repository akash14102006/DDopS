CREATE TABLE accounts(
 id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, password TEXT, google TEXT UNIQUE,
 scope TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','reviewer','operator','viewer','jury')),
 state TEXT NOT NULL CHECK(state IN ('pending','active','closing','closed')),
 created INTEGER, verified INTEGER, mfa TEXT, pending_mfa TEXT, last_step INTEGER DEFAULT 0,
 analytics INTEGER DEFAULT 0, subject TEXT UNIQUE, revision INTEGER DEFAULT 1
);
CREATE INDEX account_scope ON accounts(scope,state);
CREATE TABLE account_sessions(digest TEXT PRIMARY KEY,actor TEXT REFERENCES accounts(id),created INTEGER,expires INTEGER,revision INTEGER);
CREATE INDEX account_session_owner ON account_sessions(actor);
CREATE TABLE recovery(actor TEXT,proof TEXT PRIMARY KEY);
CREATE TABLE account_links(proof TEXT PRIMARY KEY, actor TEXT, purpose TEXT, target TEXT, expires INTEGER, UNIQUE(actor,purpose));
CREATE TABLE oidc_states(state TEXT PRIMARY KEY, verifier TEXT, nonce TEXT, expires INTEGER, terms TEXT);
CREATE TABLE legal_versions(hash TEXT PRIMARY KEY,version TEXT,document TEXT);
CREATE TABLE choices(actor TEXT,purpose TEXT,value INTEGER,hash TEXT,at INTEGER);
CREATE INDEX choices_owner ON choices(actor,purpose,at);
CREATE TABLE privacy(id TEXT PRIMARY KEY,actor TEXT,kind TEXT,note TEXT,status TEXT,created INTEGER,updated INTEGER);
CREATE UNIQUE INDEX open_privacy ON privacy(actor,kind) WHERE status='open';
CREATE TABLE security_events(seq INTEGER PRIMARY KEY,at INTEGER,actor TEXT,scope TEXT,action TEXT,result TEXT,request_id TEXT);
CREATE INDEX security_scope ON security_events(scope,at);
CREATE TRIGGER security_immutable BEFORE UPDATE ON security_events BEGIN SELECT RAISE(ABORT,'immutable audit'); END;
CREATE TABLE jobs(id TEXT PRIMARY KEY,actor TEXT,scope TEXT,kind TEXT,ref TEXT,created INTEGER,state TEXT,due INTEGER,attempt INTEGER DEFAULT 0,lease TEXT,expires INTEGER,reason TEXT,finished INTEGER);
CREATE INDEX jobs_due ON jobs(state,due);
CREATE INDEX jobs_actor ON jobs(actor,kind,created);
CREATE TABLE product_events(id TEXT PRIMARY KEY,actor TEXT,scope TEXT,subject TEXT,event TEXT,at INTEGER,accepted INTEGER);
CREATE INDEX product_scope ON product_events(scope,at);
CREATE TABLE admission_events(k TEXT,t INTEGER);
CREATE INDEX admission_window ON admission_events(k,t);
CREATE TABLE team_invites(email TEXT PRIMARY KEY, scope TEXT, role TEXT, issuer TEXT, expires INTEGER);
