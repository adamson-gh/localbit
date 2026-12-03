// LocalBit: hosted API prices for the open models it knows - the same model someone else runs - kept as a history.
// (Dec 3, 2026, owner: "go ahead and build it") Once a day the Worker's scheduled run reads OpenRouter's public model list
// (GET https://openrouter.ai/api/v1/models - no key, prices in USD per token) and saves a model's price only when it changes.
// Which OpenRouter model is "the same model" is set by hand in data/models.json ("openrouter" on each model), never guessed.
// Skipped: router entries (price -1) and ":free" / ":batch" variants. A list that comes back broken - fewer than half of the
// mapped models found - is recorded as "couldn't read" and writes no prices, so a site change never looks like a price change.

export const SOURCE = "openrouter";
export const LIST_URL = "https://openrouter.ai/api/v1/models";
const UA = "LocalBit (+https://localbit.adamson-cf.workers.dev/about)";

export function perMillion(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6 * 10000) / 10000 : null;
}

// models: LocalBit's models (with .openrouter ids); list: OpenRouter's data array -> [{model_id, source_id, input_per_m, output_per_m}]
export function pick(models, list) {
  const byId = new Map((list || []).map(x => [x && x.id, x]));
  const out = [];
  for (const m of models) {
    if (!m.openrouter) continue;
    const x = byId.get(m.openrouter);
    if (!x || !x.pricing || String(x.pricing.prompt) === "-1") continue;
    const input = perMillion(x.pricing.prompt), output = perMillion(x.pricing.completion);
    if (input === null || output === null || (input === 0 && output === 0)) continue;   // free tiers aren't a price
    out.push({ model_id: m.id, source_id: x.id, input_per_m: input, output_per_m: output });
  }
  return out;
}

export async function updatePrices(env, models, { fetcher = fetch, now = new Date() } = {}) {
  const day = now.toISOString().slice(0, 10), ts = now.toISOString();
  const mapped = models.filter(m => m.openrouter).length;
  const run = async (status, detail) => {
    try { await env.DB.prepare("INSERT INTO collector_runs (ts, name, status, detail) VALUES (?, ?, ?, ?)").bind(ts, "api_prices", status, detail).run(); }
    catch { /* the run's result still stands */ }
    return { status, detail };
  };
  if (!env || !env.DB) return { status: "no database", detail: "" };
  let list;
  try {
    const r = await fetcher(LIST_URL, { headers: { "user-agent": UA, accept: "application/json" } });
    if (!r.ok) return run("couldn't read", `HTTP ${r.status}`);
    list = (await r.json()).data;
  } catch (e) { return run("couldn't read", (e && e.name) || "fetch failed"); }
  const rows = pick(models, list);
  if (rows.length < Math.ceil(mapped / 2)) return run("couldn't read", `found ${rows.length} of ${mapped} mapped models`);
  let changed = 0, same = 0;
  for (const p of rows) {
    const last = await env.DB.prepare("SELECT first_seen, input_per_m, output_per_m FROM api_price WHERE model_id = ? AND source = ? ORDER BY first_seen DESC LIMIT 1")
      .bind(p.model_id, SOURCE).first();
    if (last && last.input_per_m === p.input_per_m && last.output_per_m === p.output_per_m) {
      await env.DB.prepare("UPDATE api_price SET last_seen = ? WHERE model_id = ? AND source = ? AND first_seen = ?").bind(day, p.model_id, SOURCE, last.first_seen).run();
      same++;
    } else {
      await env.DB.prepare("INSERT OR REPLACE INTO api_price (model_id, source, source_id, input_per_m, output_per_m, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(p.model_id, SOURCE, p.source_id, p.input_per_m, p.output_per_m, day, day).run();
      changed++;
    }
  }
  return run("ok", `${rows.length} of ${mapped} models: ${changed} new or changed, ${same} unchanged`);
}
