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
