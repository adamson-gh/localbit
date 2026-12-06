// (Dec 5, owner: "Yes") estimates checked against real results; the likely range from that record. Made-up models, cards and results.
// node test/test_accuracy.mjs
import { record, aboutHtml, MIN_RESULTS } from "../src/accuracy.js";
import { estimate, setRange } from "../src/estimate.js";
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) pass++; else { fail++; console.log("  FAIL", name, got === undefined ? "" : JSON.stringify(got).slice(0, 300)); } };
const models = [{ id: "m8", name: "Made-up 8B", params_b: 8, layers: 32, kv_heads: 8, head_dim: 128 }, { id: "moe", name: "Made-up MoE", params_b: 30, active_b: 3, layers: 48, kv_heads: 4, head_dim: 128 }];
const gpus = [{ id: "g24", name: "Made-up 24GB", vram_gb: 24, bandwidth_gbs: 900, vendor: "nvidia" }];
const Q = { Q4_K_M: 4.85 };
const est = (m) => estimate(models.find(x => x.id === m), gpus[0], { context: 8192 }, Q).gen_tokens_per_s;
const base = est("m8"), mo = est("moe");
const rows = [];
for (let i = 0; i < 20; i++) rows.push({ model: "m8", gpu: "g24", context: 8192, gen_tps: base * (0.9 + i * 0.01) });   // 0.90 .. 1.09
for (let i = 0; i < 4; i++) rows.push({ model: "moe", gpu: "g24", context: 8192, gen_tps: mo * 1.7, community: true });
const r = record(rows, models, gpus, Q);
check("every usable result is compared", r.results === 24 && r.community === 4, r);
check("typical error is the median, in %", r.median_off_pct >= 4 && r.median_off_pct <= 10, r.median_off_pct);
check("the range covers the middle 80%", r.range && r.range[0] <= 0.95 && r.range[1] >= 1.05 && r.inside_range >= Math.floor(0.75 * r.results), r);
check("a family that runs much faster than estimated is named as a weak spot", r.weak.some(w => /mixture-of-experts/.test(w) && /1\.7x faster/.test(w)), r.weak);
check("too few results: no range (the old +/-15% stays)", record(rows.slice(0, MIN_RESULTS - 1), models, gpus, Q).range === null);
check("unknown models, cards or empty speeds are skipped", record([{ model: "x", gpu: "g24", gen_tps: 5 }, { model: "m8", gpu: "g24", gen_tps: 0 }], models, gpus, Q).results === 0);
const b = estimate(models[0], gpus[0], { context: 8192 }, Q);
check("default range is +/-15%", Math.abs(b.gen_tokens_per_s_range[0] - Math.round(b.gen_tokens_per_s * 0.85 * 10) / 10) < 0.11, b);
setRange(0.8, 1.3);
const a = estimate(models[0], gpus[0], { context: 8192 }, Q);
check("setRange moves the likely range - not the estimate", a.gen_tokens_per_s === b.gen_tokens_per_s && Math.abs(a.gen_tokens_per_s_range[1] - Math.round(a.gen_tokens_per_s * 1.3 * 10) / 10) < 0.11, a);
setRange(0.85, 1.15);
const h = aboutHtml(r);
check("the /about paragraph states the record", /Compared with 24 real results \(4 from the community\)/.test(h) && /about 8 in 10/.test(h) && /weak spots/.test(h), h);
check("no results: no paragraph", aboutHtml(record([], models, gpus)) === "");
// (Dec 6, owner: "yes") the speed is for the start of a conversation; the full-window figure says how far it slows
const at = c => estimate(models[1], gpus[0], { context: c }, Q);
check("start-of-conversation speed barely moves with the window size", Math.abs(at(32768).gen_tokens_per_s - at(4096).gen_tokens_per_s) / at(4096).gen_tokens_per_s < 0.05, [at(4096).gen_tokens_per_s, at(32768).gen_tokens_per_s]);
check("a long window adds how far it slows as it fills", at(32768).gen_tokens_per_s_full_window > 0 && at(32768).gen_tokens_per_s_full_window < at(32768).gen_tokens_per_s, at(32768));
check("a short window where it barely slows doesn't add it", estimate(models[0], gpus[0], { context: 1024 }, Q).gen_tokens_per_s_full_window === undefined);
console.log(`${pass}/${pass + fail} pass`);
if (fail) { console.log("ACCURACY TESTS FAILED"); process.exit(1); }
