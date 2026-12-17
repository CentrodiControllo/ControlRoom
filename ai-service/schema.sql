-- Monetary values are integer nanodollars (USD x 1,000,000,000).
-- Deploy to an isolated D1 database. The service starts disabled.
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK(id=1),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  budget_nusd INTEGER NOT NULL DEFAULT 0 CHECK(budget_nusd BETWEEN 0 AND 1000000000000),
  planned_eur_cents INTEGER NOT NULL DEFAULT 500 CHECK(planned_eur_cents>=0)
);
INSERT OR IGNORE INTO settings(id) VALUES(1);

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  monthly_limit_nusd INTEGER CHECK(monthly_limit_nusd>=0)
);
CREATE TABLE IF NOT EXISTS apps (
  id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1))
);
INSERT OR IGNORE INTO apps(id) VALUES('fitness'),('fitness-rosy'),('library'),('problem-solving');
CREATE TABLE IF NOT EXISTS permissions (
  project TEXT NOT NULL,
  uid TEXT NOT NULL,
  app TEXT NOT NULL REFERENCES apps(id),
  model TEXT NOT NULL,
  person TEXT NOT NULL REFERENCES people(id),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  PRIMARY KEY(project,uid,app,model)
);
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  project TEXT NOT NULL,
  uid TEXT NOT NULL,
  person TEXT NOT NULL REFERENCES people(id),
  app TEXT NOT NULL REFERENCES apps(id),
  model TEXT NOT NULL,
  month TEXT NOT NULL,
  created_at TEXT NOT NULL,
  request_key TEXT NOT NULL,
  reserved_nusd INTEGER NOT NULL CHECK(reserved_nusd>0),
  actual_nusd INTEGER CHECK(actual_nusd>=0),
  input_tokens INTEGER CHECK(input_tokens>=0),
  output_tokens INTEGER CHECK(output_tokens>=0),
  status TEXT NOT NULL CHECK(status IN ('reserved','completed','uncertain')),
  UNIQUE(project,uid,app,request_key)
);
CREATE INDEX IF NOT EXISTS requests_month ON requests(month);
CREATE INDEX IF NOT EXISTS requests_month_person ON requests(month,person);
CREATE INDEX IF NOT EXISTS requests_month_app ON requests(month,app);
CREATE INDEX IF NOT EXISTS requests_person_date ON requests(person,created_at);
-- One atomic INSERT evaluates current authorizations and both limits while
-- reserving the worst-case cost. SQLite serializes competing writes.
CREATE TRIGGER IF NOT EXISTS reserve_budget BEFORE INSERT ON requests
BEGIN
  SELECT CASE WHEN NEW.status<>'reserved' OR NEW.actual_nusd IS NOT NULL THEN RAISE(ABORT,'invalid_reservation') END;
  SELECT CASE WHEN NOT EXISTS(
    SELECT 1 FROM settings s, permissions p
    JOIN people u ON u.id=p.person JOIN apps a ON a.id=p.app
    WHERE s.id=1 AND s.enabled=1 AND p.enabled=1 AND u.enabled=1 AND a.enabled=1
    AND p.project=NEW.project AND p.uid=NEW.uid AND p.app=NEW.app
    AND p.model=NEW.model AND p.person=NEW.person
  ) THEN RAISE(ABORT,'disabled_or_forbidden') END;
  SELECT CASE WHEN (SELECT COUNT(*) FROM requests WHERE person=NEW.person AND created_at>=substr(NEW.created_at,1,10)||'T00:00:00.000Z')>=250
    THEN RAISE(ABORT,'daily_limit') END;
  SELECT CASE WHEN
    NEW.reserved_nusd + COALESCE((SELECT SUM(COALESCE(actual_nusd,reserved_nusd)) FROM requests WHERE month=NEW.month OR actual_nusd IS NULL),0)
    > (SELECT budget_nusd FROM settings WHERE id=1)
    THEN RAISE(ABORT,'budget_exhausted') END;
  SELECT CASE WHEN
    NEW.reserved_nusd + COALESCE((SELECT SUM(COALESCE(actual_nusd,reserved_nusd)) FROM requests WHERE person=NEW.person AND (month=NEW.month OR actual_nusd IS NULL)),0)
    > COALESCE((SELECT monthly_limit_nusd FROM people WHERE id=NEW.person),9223372036854775807)
    THEN RAISE(ABORT,'user_budget_exhausted') END;
END;
-- Never let an unexpected overage be hidden. Stop new calls for administrator review.
CREATE TRIGGER IF NOT EXISTS stop_on_overage AFTER UPDATE OF actual_nusd ON requests
WHEN NEW.actual_nusd > OLD.reserved_nusd
BEGIN
  UPDATE settings SET enabled=0 WHERE id=1;
END;

