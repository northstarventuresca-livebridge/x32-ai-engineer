CREATE TABLE IF NOT EXISTS eq_runs (
 id TEXT PRIMARY KEY, group_id TEXT NOT NULL, captured_at TEXT NOT NULL,
 channel INTEGER NOT NULL, channel_name TEXT NOT NULL, mode TEXT NOT NULL,
 concern TEXT NOT NULL, endpoint TEXT NOT NULL, revision INTEGER NOT NULL,
 status TEXT NOT NULL, record_json TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS eq_runs_time ON eq_runs(captured_at DESC,id);
CREATE INDEX IF NOT EXISTS eq_runs_channel ON eq_runs(channel,captured_at DESC);
CREATE INDEX IF NOT EXISTS eq_runs_group ON eq_runs(group_id);
CREATE TABLE IF NOT EXISTS eq_events (
 id TEXT PRIMARY KEY, run_id TEXT NOT NULL, created_at TEXT NOT NULL,
 status TEXT NOT NULL, event_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS eq_events_run ON eq_events(run_id,created_at);
