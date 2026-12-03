// LocalBit: "API or your own card?" (src/cost.js) and the daily hosted-price collector (src/prices.js) - made-up price lists and a
// fake database; nothing real is fetched. node test/test_cost.mjs
import fs from "fs";
import * as C from "../src/cost.js";
import * as P from "../src/prices.js";
let ok = 0, bad = 0;
const check = (name, cond, got) => { cond ? ok++ : bad++; console.log((cond ? "PASS " : "FAIL ") + name + (cond ? "" : "  got: " + String(JSON.stringify(got)).slice(0, 300))); };
const M = JSON.parse(fs.readFileSync(new URL("../data/models.json", import.meta.url))).models;
const G = JSON.parse(fs.readFileSync(new URL("../data/gpus.json", import.meta.url))).gpus;

// prices: per token -> per million; routers (-1), free tiers and unmapped models skipped
check("per token -> per million", P.perMillion("0.00000196") === 1.96 && P.perMillion("-1") === null && P.perMillion("x") === null);
const models = [{ id: "made-a", openrouter: "lab/made-a" }, { id: "made-b", openrouter: "lab/made-b" }, { id: "made-c", openrouter: "lab/made-c" }, { id: "made-d" }];
const list = [{ id: "lab/made-a", pricing: { prompt: "0.0000001", completion: "0.0000003" } }, { id: "lab/made-b", pricing: { prompt: "-1", completion: "-1" } },
              { id: "lab/made-c", pricing: { prompt: "0", completion: "0" } }, { id: "lab/made-a:free", pricing: { prompt: "0", completion: "0" } }];
const picked = P.pick(models, list);
check("pick: only the mapped model with a real price", picked.length === 1 && picked[0].model_id === "made-a" && picked[0].output_per_m === 0.3, picked);
check("every mapping points at an OpenRouter id with a vendor (lab/model)", M.filter(m => m.openrouter).every(m => /^[a-z0-9-]+\/[a-z0-9.\-]+$/.test(m.openrouter)) && M.filter(m => m.openrouter).length >= 15);

// the collector against a fake database
function fakeDB() {
  const t = { prices: [], runs: [] };
  return { t, prepare: sql => ({ bind: (...v) => ({
    first: async () => { if (/FROM api_price WHERE model_id/.test(sql)) { const r = t.prices.filter(p => p.model_id === v[0]).sort((a, b) => b.first_seen.localeCompare(a.first_seen)); return r[0] || null; } return null; },
    run: async () => {
      if (/^INSERT INTO collector_runs/.test(sql)) t.runs.push({ status: v[2], detail: v[3] });
      else if (/^INSERT OR REPLACE INTO api_price/.test(sql)) { t.prices = t.prices.filter(p => !(p.model_id === v[0] && p.first_seen === v[5])); t.prices.push({ model_id: v[0], source_id: v[2], input_per_m: v[3], output_per_m: v[4], first_seen: v[5], last_seen: v[6] }); }
      else if (/^UPDATE api_price SET last_seen/.test(sql)) { const p = t.prices.find(p => p.model_id === v[1] && p.first_seen === v[3]); if (p) p.last_seen = v[0]; }
    } }) }) };
}
const two = [{ id: "made-a", openrouter: "lab/made-a" }, { id: "made-e", openrouter: "lab/made-e" }];
const page = (a, e) => async () => ({ ok: true, json: async () => ({ data: [{ id: "lab/made-a", pricing: { prompt: "0.0000001", completion: a } }, { id: "lab/made-e", pricing: { prompt: "0.0000002", completion: e } }] }) });
const db = fakeDB(), env = { DB: db };
let r = await P.updatePrices(env, two, { fetcher: page("0.0000003", "0.0000006"), now: new Date("2026-12-03T08:23:00Z") });
check("first run: both prices saved, run recorded ok", r.status === "ok" && db.t.prices.length === 2 && db.t.runs[0].status === "ok", [r, db.t]);
r = await P.updatePrices(env, two, { fetcher: page("0.0000003", "0.0000006"), now: new Date("2026-12-04T08:23:00Z") });
check("same prices next day: nothing new, last_seen moves", db.t.prices.length === 2 && db.t.prices.every(p => p.last_seen === "2026-12-04"), db.t.prices);
r = await P.updatePrices(env, two, { fetcher: page("0.0000004", "0.0000006"), now: new Date("2026-12-05T08:23:00Z") });
check("a price change: a new row from that day, the old one kept", db.t.prices.length === 3 && db.t.prices.some(p => p.model_id === "made-a" && p.first_seen === "2026-12-05" && p.output_per_m === 0.4), db.t.prices);
r = await P.updatePrices(env, two, { fetcher: async () => ({ ok: true, json: async () => ({ data: [] }) }), now: new Date("2026-12-06T08:23:00Z") });
check("a broken list: 'couldn't read', no prices written", r.status === "couldn't read" && db.t.prices.length === 3 && db.t.runs.pop().status === "couldn't read", r);
r = await P.updatePrices(env, two, { fetcher: async () => { throw new TypeError("network"); }, now: new Date("2026-12-07T08:23:00Z") });
check("a failed fetch: 'couldn't read'", r.status === "couldn't read" && db.t.prices.length === 3, r);

// cost: measured power when LocalBit ran it, rated power otherwise, the API often wins, break-even with a card price
const g3090 = G.find(g => g.id === "rtx-3090"), m27 = { id: "made-27b" };
const meas = [{ model: "made-27b", gpu: "rtx-3090", power_w: 290 }, { model: "made-27b", gpu: "rtx-3090", power_w: 300 }];
let c = C.compare({ model: m27, gpu: g3090, tps: 50, tpsBasis: "measured", measured: meas, price: { output_per_m: 2, input_per_m: 0.1, source_id: "lab/made-27b", last_seen: "2026-12-03" } });
const local = 300 / 1000 * (1e6 / 50 / 3600) * 18.2 / 100;
check("measured power used; electricity per million worked out", c.data.watts === 300 && Math.abs(c.data.local_output_per_m - local) < 0.002 && /300 W measured/.test(c.lines[1]), c);
check("no card price: says what's saved and asks for card_price", /Saving .* per million output tokens - give card_price/.test(c.lines[2]), c.lines);
c = C.compare({ model: m27, gpu: g3090, tps: 50, tpsBasis: "measured", measured: meas, price: { output_per_m: 2, input_per_m: 0.1, source_id: "x/y", last_seen: "2026-12-03" }, opts: { card_price: 800 } });
const want = 800 / (2 - local) * 1e6;
check("card price: the pay-off point in tokens", Math.abs(c.data.break_even_tokens - want) < 1 && /pays for itself after about/.test(c.lines[2]), c);
c = C.compare({ model: m27, gpu: g3090, tps: 50, tpsBasis: "measured", measured: meas, price: { output_per_m: 0.05, input_per_m: 0.01, source_id: "x/y", last_seen: "2026-12-03" }, opts: { card_price: 800 } });
check("API cheaper than the electricity: says the card never pays for itself", /never pays for itself/.test(c.lines.join(" ")) && c.data.break_even_tokens === null, c.lines);
c = C.compare({ model: m27, gpu: G.find(g => g.id === "rtx-4060"), tps: 30, tpsBasis: "estimated", measured: [], price: { output_per_m: 2, input_per_m: 0.1, source_id: "x/y", last_seen: "2026-12-03" } });
check("no measurement: 85% of the rated board power, said so", c.data.watts === Math.round(115 * 0.85) && /estimated from its rated 115 W/.test(c.lines[1]), c.lines);
c = C.compare({ model: m27, gpu: { id: "made-card", name: "Made Card" }, tps: 30, tpsBasis: "estimated", measured: [], price: { output_per_m: 2, input_per_m: 0.1, source_id: "x/y", last_seen: "2026-12-03" } });
check("unknown power: says so, no made-up electricity number", c.data.local_output_per_m === null && /power draw isn't known/.test(c.lines[1]), c.lines);
check("your own electricity rate is used and named", /12¢\/kWh your rate/.test(C.compare({ model: m27, gpu: g3090, tps: 50, tpsBasis: "measured", measured: meas, price: { output_per_m: 2, input_per_m: 0.1, source_id: "x/y", last_seen: "d" }, opts: { electricity_cents: 12 } }).lines[1]));
check("no price, or several cards: nothing added", C.compare({ model: m27, gpu: g3090, tps: 50, measured: meas, price: null }) === null && C.compare({ model: m27, gpu: { ...g3090, cards: 2 }, tps: 50, measured: meas, price: { output_per_m: 1 } }) === null);

// the Worker: check_fit and cost_compare with a price in the database
const worker = (await import("../src/worker.js")).default;
const priceRow = { model_id: "qwen3.8-27b", source_id: "qwen/qwen3.8-27b", input_per_m: 0.06, output_per_m: 1.96, last_seen: "2026-12-03" };
const wenv = { STATS_KEY: "made-up-key", DB: { prepare: sql => ({ all: async () => ({ results: /FROM api_price/.test(sql) ? [priceRow] : [] }), first: async () => ({ n: 1 }),
  bind: () => ({ run: async () => {}, all: async () => ({ results: [] }), first: async () => null }) }) } };
const ctx = { waitUntil: () => {} };
const rpc = async body => (await worker.fetch(new Request("https://localbit.example.workers.dev/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "user-agent": "Claude-User" }, body: JSON.stringify(body) }), wenv, ctx)).json();
let j = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "check_fit", arguments: { model: "qwen3.8:27b", hardware: "RTX 3090", card_price: 800 } } });
const t = j.result.content[0].text;
check("check_fit adds the API-or-own-card lines with the source and date", /API or your own card .*\$1\.96 per million .*qwen\/qwen3\.8-27b, checked 2026-12-03/.test(t) && /pays for itself|never pays/.test(t), t);
check("...and the numbers in the structured result", j.result.structuredContent && j.result.structuredContent.api_or_own_card && j.result.structuredContent.api_or_own_card.api_output_per_m === 1.96, j.result.structuredContent && j.result.structuredContent.api_or_own_card);
j = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "cost_compare", arguments: { model: "qwen3.8 27b", hardware: "rtx 3090" } } });
check("cost_compare answers on its own", !j.result.isError && /API or your own card/.test(j.result.content[0].text) && j.result.structuredContent.api_output_per_m === 1.96, j.result);
j = await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "cost_compare", arguments: { model: "llama 3.2 1b", hardware: "rtx 3090" } } });
check("cost_compare with no hosted price: says so plainly", /no hosted price for this model yet/.test(j.result.content[0].text), j.result.content[0].text);
j = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/list" });
check("cost_compare is listed for agents", j.result.tools.some(x => x.name === "cost_compare" && x.outputSchema), j.result.tools.map(x => x.name));
const st = await worker.fetch(new Request("https://localbit.example.workers.dev/collectors"), wenv, ctx);
check("/collectors is owner-only", st.status === 403, st.status);
check("the daily run is wired (scheduled + a cron)", typeof worker.scheduled === "function" && /crons = \["23 8 \* \* \*"\]/.test(fs.readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8")));
console.log(`cost tests: ${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
