-- LocalBit's log: what was asked, never who asked (no IP addresses, no accounts).
CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,            -- UTC time
  kind TEXT,                   -- mcp_init, mcp_list, mcp_call, api, page, home, llms_txt
  client TEXT,                 -- the MCP client's self-reported name and version
  ua TEXT,                     -- known agent name from the user agent, or its first 60 characters
  tool TEXT,
  model_q TEXT,                -- the model as asked (80 characters at most)
  hw_q TEXT,                   -- the hardware as asked
  model_id TEXT, gpu_id TEXT,  -- what LocalBit matched them to
  verdict TEXT, context INTEGER, quant TEXT
);
CREATE INDEX IF NOT EXISTS calls_ts ON calls (ts);

-- Reports that an answer was wrong or something is missing: what was seen, never who (no IPs; emails, numbers and links removed from notes).
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL, source TEXT, client TEXT,
  model_q TEXT, hw_q TEXT, model_id TEXT, gpu_id TEXT,
  problem TEXT, obs_tps REAL, obs_mem_gb REAL, context INTEGER, runtime TEXT, note TEXT,
  receipt TEXT, status TEXT   -- (Nov 27) a random receipt code for get_status; status received / fixed / closed
);
CREATE INDEX IF NOT EXISTS reports_ts ON reports (ts);

-- Failures inside LocalBit (Nov 25): where and what, never who.
CREATE TABLE IF NOT EXISTS errors (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, path TEXT, tool TEXT, message TEXT);
CREATE INDEX IF NOT EXISTS errors_ts ON errors (ts);

-- Addresses asked for that don't exist (Nov 25): the path only, and the caller's self-reported name - never an IP.
CREATE TABLE IF NOT EXISTS misses (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, path TEXT, ua TEXT);
CREATE INDEX IF NOT EXISTS misses_ts ON misses (ts);

-- Measurements people contributed with the 3-minute test (Nov 26): one row per context; never who sent it.
CREATE TABLE IF NOT EXISTS submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, source TEXT, client TEXT, recipe_version TEXT,
  model_q TEXT, model_id TEXT, quant TEXT, hw_q TEXT, gpu_id TEXT, cards INTEGER, memory_gb REAL, context INTEGER, gen_tps REAL, prompt_tps REAL,
  all_on_gpu INTEGER, loaded_gb REAL, runtime TEXT, os TEXT, est_tps REAL, ratio REAL, status TEXT, reasons TEXT, receipt TEXT, gpu_pct INTEGER);
CREATE INDEX IF NOT EXISTS submissions_ts ON submissions (ts);

-- (Dec 3, 2026) hosted API prices for the open models LocalBit knows, kept as a history; and each daily collector run
CREATE TABLE IF NOT EXISTS api_price (
  model_id TEXT NOT NULL,      -- LocalBit's model id
  source TEXT NOT NULL,        -- where the price came from (openrouter)
  source_id TEXT,              -- the model's id there
  input_per_m REAL,            -- USD per million input tokens
  output_per_m REAL,           -- USD per million output tokens
  first_seen TEXT NOT NULL,    -- UTC day this price was first seen
  last_seen TEXT NOT NULL,     -- UTC day it was last seen unchanged
  PRIMARY KEY (model_id, source, first_seen)
);
CREATE TABLE IF NOT EXISTS collector_runs (
  ts TEXT NOT NULL,            -- UTC time
  name TEXT NOT NULL,          -- api_prices
  status TEXT NOT NULL,        -- ok / couldn't read / no database
  detail TEXT
);
CREATE INDEX IF NOT EXISTS collector_runs_ts ON collector_runs (ts);
