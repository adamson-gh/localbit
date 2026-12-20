// LocalBit - will this AI model run on this hardware? Pure functions, no I/O.
// Memory = weights at the chosen quantization + the attention cache for the context + a little runtime overhead.
// Speed  = generating a token reads every active weight once, so it's bound by memory bandwidth:
//          tokens/s ~= efficiency x bandwidth / bytes read per token. Efficiency is calibrated on measured runs
//          (RTX 3090, Qwen3.8 27B Q4_K_M, Ollama: 47.7 tok/s measured vs 56.5 theoretical -> ~0.84).

const GiB = 2 ** 30;
const EFF = { nvidia: 0.81, amd: 0.7, apple: 0.7, intel: 0.6 };   // (Dec 6) nvidia re-fit on the node's 46 results after the start-of-conversation change (was 0.82); the others have no measurements yet
export const START_TOKENS = 1024;   // (Dec 6) what the cache holds at the start of a conversation, for the speed estimate
// (Dec 13, Morty's Agents page: estimates off by more than 10% - small models too fast, big ones too slow) each token also has a fixed
// cost - launching the kernels, sampling - that bandwidth doesn't explain. Fit on the node's 43 results that fit in memory: nvidia
// efficiency 0.81, MoE 0.65, 1.4 ms a token. Median miss 9.6% -> 5.7%, misses over 10%: 17 -> 9 (gpt-oss, gemma4-26b-a4b, qwen3.8-27b).
const PER_TOKEN_S = 0.0014;
const MOE_EFF = 0.65;             // expert routing and smaller kernels cost much of the bandwidth win - a rough guess until measured results replace it
const CPU_BW_GBS = 60;           // a typical desktop's system memory, for the part that doesn't fit on the card
const RESERVE_GIB = 0.6;         // what the desktop, browser and drivers usually keep on a discrete card

export function norm(s) {
  return String(s || "").toLowerCase().replace(/[’']/g, "").replace(/\b(nvidia|geforce|amd|radeon|intel|apple|graphics|card|gpu|my|an?|the)\b/g, " ")
    .replace(/[_]/g, " ").replace(/\s+/g, " ").trim();
}
const squash = s => norm(s).replace(/[\s.\-:]/g, "");

function bestMatch(q, rows) {
  const nq = norm(q), sq = squash(q);
  if (!sq) return null;
  let best = null, bestLen = 0, bestAlias = null;
  for (const r of rows) {
    for (const a of [r.id, r.name, ...(r.aliases || [])]) {
      const sa = squash(a);
      if (!sa) continue;
      if (sa === sq) { r.__alias = a; return r; }                // exact
      // whole-alias containment, longest wins ("rtx 4060 ti 16gb" beats "4060 ti" beats "4060")
      const re = new RegExp("(^|[^a-z0-9])" + norm(a).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s.\\-:]*") + "($|[^a-z0-9])");
      if (re.test(nq) && sa.length > bestLen) { best = r; bestLen = sa.length; bestAlias = a; }
    }
  }
  if (best) best.__alias = bestAlias;
  return best;
}
// (Nov 25: "wouldn't want them having a bad experience") an alias that names another model ("deepseek-r1:14b" is built on Qwen2.5 14B)
// gets a note saying what it was sized as; an unknown name gets the closest known names
function viaAlias(q, row) {
  const a = row.__alias || "", sn = squash(row.name), sq = squash(q);
  return a && a !== row.id && a !== row.name && !sq.includes(sn) && !sn.includes(sq) && /[a-z]{3,}/.test(norm(a).replace(norm(row.name), "")) ? a : null;
}
export function closest(q, rows, n = 3) {
  const words = norm(q).split(" ").filter(w => w.length > 1);
  if (!words.length) return [];
  const score = r => { const hay = norm([r.id, r.name, ...(r.aliases || [])].join(" ")); return words.reduce((s, w) => s + (hay.includes(w) ? (/\d/.test(w) ? 2 : 1) : 0), 0); };
  return rows.map(r => [score(r), r]).filter(x => x[0] > 0).sort((x, y) => y[0] - x[0]).slice(0, n).map(x => x[1].name);
}
// Apple chips not in the list by name: unified memory, ~75% usable by the GPU, bandwidth by chip tier
const APPLE_BW = { m1: [68, 200, 400, 800], m2: [100, 200, 400, 800], m3: [100, 150, 400, 819], m4: [120, 273, 546, 819] };

// (Nov 25: "2x RTX 3090" was answered for one card) several identical cards: memory adds up, the model is split by layers, so
// speed stays near one card's (each token still passes every layer) less ~10% for the hand-off between cards
const MULTI = /^\s*(?:(\d)\s*(?:x|×|\*)\s*|(dual|two|pair of|triple|three|quad|four)\s+)|\s(?:x|×)\s*(\d)\s*$/i;
const WORDN = { dual: 2, two: 2, "pair of": 2, triple: 3, three: 3, quad: 4, four: 4 };
export function findGpu(q, gpus) {
  const mq = String(q || "").match(MULTI), cards = mq ? +(mq[1] || mq[3]) || WORDN[(mq[2] || "").toLowerCase()] || 1 : 1;
  if (cards > 1 && cards <= 8) {
    const one = findGpu(String(q).replace(MULTI, " ").trim(), gpus);
    if (one && one.vendor !== "apple") return { ...one, id: `${cards}x-${one.id}`, name: `${cards}× ${one.name}`, vram_gb: one.vram_gb * cards, cards, per_card_gb: one.vram_gb };
  }
  const g = bestMatch(q, gpus);
  if (g) { const via = viaAlias(q, g); const { __alias, ...row } = g; return { ...row, matched: "known", ...(via ? { asked_as: q } : {}) }; }
  const n = norm(q), mm = n.match(/\b(m[1-4])\s*(pro|max|ultra)?\b/), gb = n.match(/(\d+(?:\.\d+)?)\s*gb/);
  if (mm || /\b(mac|macbook|imac|mac mini|mac studio)\b/.test(n)) {   // a Mac LocalBit doesn't list by name
    const chip = mm ? mm[1] : "m2", tier = mm && mm[2] ? ["pro", "max", "ultra"].indexOf(mm[2]) + 1 : 0;
    const mem = gb ? +gb[1] : [16, 24, 64, 128][tier];
    return { id: `generic-${chip}${tier ? "-" + mm[2] : ""}-${mem}gb`, name: `Apple ${chip.toUpperCase()}${tier ? " " + mm[2][0].toUpperCase() + mm[2].slice(1) : ""} (${mem} GB)${gb ? "" : " - memory not given, assumed"}`,
             vendor: "apple", vram_gb: mem, usable_fraction: 0.75, bandwidth_gbs: APPLE_BW[chip][tier], matched: "generic" };
  }
  const m = n.match(/(\d+(?:\.\d+)?)\s*gb/);
  if (m) {   // "a 12 GB card" - memory known, bandwidth not: assume a mid-range card
    return { id: "generic-" + m[1] + "gb", name: m[1] + " GB graphics card (model not given)", vendor: "nvidia", vram_gb: +m[1], bandwidth_gbs: 450, matched: "generic" };
  }
  return null;
}

// (Nov 25 check: people asked "llama 3.3" and "Qwen 2.5" with no size) a family name alone: the one size LocalBit knows, or the list
export function familyOf(q, models) {
  const sq = squash(q);
  if (!sq || /\d+(\.\d+)?b$/.test(sq)) return [];
  return models.filter(m => squash(m.name).startsWith(sq) && /^\d/.test(squash(m.name).slice(sq.length).replace(/^[a-z]?/, "")));
}
// (Nov 26, fresh-agent test: "lama3.1 8b" was sized as an unknown 8B model) a slip of a letter or two in the name matches the
// known model - only when every number agrees, so "8b" never becomes "70b"
function edits(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
export function typoMatch(q, rows) {
  const sq = squash(q), nums = s => (norm(s).match(/\d+(?:\.\d+)?/g) || []).join(",");
  if (sq.length < 6) return null;
  let best = null, bestD = 3;
  for (const r of rows) for (const a of [r.name, ...(r.aliases || [])]) {
    if (nums(a) !== nums(q)) continue;
    const d = edits(sq, squash(a));
    if (d < bestD && d <= (sq.length >= 10 ? 2 : 1)) { best = r; bestD = d; }
  }
  if (!best) return null;
  const { __alias, ...row } = best;
  return row;
}
export function findModel(q, models) {
  const fam = familyOf(q, models);
  if (fam.length === 1 && !bestMatch(q, models)) return { ...fam[0], matched: "known", family_only: q };
  const mdl = bestMatch(q, models);
  if (mdl) { const via = viaAlias(q, mdl); const { __alias, ...row } = mdl; return { ...row, matched: "known", ...(via ? { asked_as: q } : {}) }; }
  const ty = typoMatch(q, models);
  if (ty) return { ...ty, matched: "known", asked_as: q };
  const m = norm(q).match(/(\d+(?:\.\d+)?)\s*b\b/);
  if (m) {   // "some 13B model" - size known, design not: a typical dense model of that size
    const p = +m[1];
    // (Dec 2, LocalBit's asks: "llama 3.3 11B" x3 - Llama 3.3 has no 11B) a known family asked in a size it doesn't come in: name its sizes
    const base = String(q).replace(/(\d+(?:\.\d+)?)\s*b\b/i, "").trim(), fam = base ? familyOf(base, models) : [];
    return { id: "generic-" + m[1] + "b", name: m[1] + "B model (design not known to LocalBit)", params_b: p, generic_kv_bytes_per_token_f16: Math.round(40000 * Math.sqrt(p)), matched: "generic",
             ...(fam.length ? { family_asked: base, family_sizes: fam.map(x => x.name) } : {}) };
  }
  return null;
}

export function quantBits(q, model, quants) {
  const s = String(q || "").toUpperCase().replace(/\s+/g, "");
  if (quants[s]) return [s, quants[s]];
  const alias = { Q4: "Q4_K_M", "4BIT": "Q4_K_M", "INT4": "Q4_K_M", Q5: "Q5_K_M", Q6: "Q6_K", Q8: "Q8_0", "8BIT": "Q8_0", INT8: "Q8_0", Q3: "Q3_K_M", Q2: "Q2_K", FP16: "F16", "16BIT": "F16" }[s];
  if (alias) return [alias, quants[alias]];
  const d = (model && model.default_quant) || "Q4_K_M";
  return [d, quants[d]];
}

export function kvBytes(model, ctx, kvBytesPerElem = 2) {
  if (model.generic_kv_bytes_per_token_f16) return model.generic_kv_bytes_per_token_f16 * ctx * (kvBytesPerElem / 2);
  const swa = model.swa_layers || 0;
  const full = model.kv_layers != null ? model.kv_layers : model.layers - swa;
  // K and V per layer; Gemma 4's global layers keep one shared tensor for both (k_eq_v), and its sliding layers can have their own
  // KV head count (kv_heads_swa)
  const perTok = (layers, heads, dim, kv) => layers * heads * dim * kv * kvBytesPerElem;
  return perTok(full, model.kv_heads, model.head_dim, model.k_eq_v ? 1 : 2) * ctx
    + perTok(swa, model.kv_heads_swa || model.kv_heads, model.head_dim_swa || model.head_dim, 2) * Math.min(ctx, model.swa_window || ctx);
}

let RANGE = [0.85, 1.15];
/** (Dec 5, owner: "Yes") the likely range as fractions of the estimate, from accuracy.record. */
export function setRange(lo, hi) { if (lo > 0 && hi >= lo) RANGE = [lo, hi]; }
export function estimate(model, gpu, opts = {}, quants = {}) {
  const ctx = Math.max(512, Math.min(+opts.context || 8192, 1048576));
  const [quant, bits] = quantBits(opts.quant, model, quants);
  const kvElem = /q8/i.test(opts.kv_cache || "") ? 1 : /q4/i.test(opts.kv_cache || "") ? 0.5 : 2;
  const weights = model.params_b * 1e9 * bits / 8;
  const kv = kvBytes(model, ctx, kvElem);
  const overhead = 0.3 * GiB + 0.01 * weights;
  const total = weights + kv + overhead;
  const usable = gpu.vram_gb * GiB * (gpu.usable_fraction || 1) - (gpu.vendor === "apple" ? 0 : RESERVE_GIB * GiB * (gpu.cards || 1));
  const verdict = total <= usable * 0.95 ? "fits" : total <= usable ? "tight" : "does_not_fit";
  const active = (model.active_b || model.params_b) * 1e9 * bits / 8;
  // (Dec 6, owner: "yes") the speed at the start of a conversation - how the node measures it: the cache is nearly empty (~1K tokens).
  // As the conversation fills the window, every token also reads the whole cache: that's the "slows to" figure.
  const kvStart = kvBytes(model, Math.min(ctx, START_TOKENS), kvElem);
  const perToken = active + kvStart, perTokenFull = active + kv;
  // (Dec 20) a model with its own measured MoE efficiency (moe_eff in data/models.json) uses it: one shared MoE figure left Gemma 4
  // 26B-A4B estimated 11-13% too fast on the 3090 at every context, while the node's measurements of it were steady
  const eff = (EFF[gpu.vendor] || 0.65) * (model.active_b ? (+model.moe_eff || MOE_EFF) : 1) * (gpu.cards > 1 ? 0.9 : 1);
  let tps;
  let tpsFull = null;
  if (verdict !== "does_not_fit") { tps = 1 / (perToken / (eff * gpu.bandwidth_gbs * 1e9) + PER_TOKEN_S); tpsFull = 1 / (perTokenFull / (eff * gpu.bandwidth_gbs * 1e9) + PER_TOKEN_S); }
  else {                                                        // the rest runs from system memory - much slower
    const f = Math.max(0, usable / total);
    tps = 1 / ((f * perToken) / (eff * gpu.bandwidth_gbs * 1e9) + ((1 - f) * perToken) / (0.7 * CPU_BW_GBS * 1e9) + PER_TOKEN_S);
  }
  const r1 = x => Math.round(x * 10) / 10;
  return {
    model: model.name, model_id: model.id, model_match: model.matched, hardware: gpu.name, hardware_id: gpu.id, hardware_match: gpu.matched,
    quant, context: ctx, verdict,
    memory_gb: { weights: r1(weights / GiB), context_cache: r1(kv / GiB), overhead: r1(overhead / GiB), total: r1(total / GiB), available: r1(usable / GiB) },
    gen_tokens_per_s: Math.max(0.1, r1(tps)),
    gen_tokens_per_s_range: [Math.max(0.1, r1(tps * RANGE[0])), r1(tps * RANGE[1])],
    ...(tpsFull && tpsFull < tps * 0.9 ? { gen_tokens_per_s_full_window: Math.max(0.1, r1(tpsFull)) } : {}),   // (Dec 5) from the record of real results (accuracy.js); +/-15% until set
    ...(gpu.cards > 1 ? { cards: gpu.cards } : {}),
    ...(model.max_ctx ? { model_max_context: model.max_ctx } : {}), ...(model.native_ctx ? { model_native_context: model.native_ctx } : {}),
    partly_on_cpu: verdict === "does_not_fit",
  };
}

export function measuredFor(est, measured) {
  const rows = measured.filter(m => m.model === est.model_id && m.gpu === est.hardware_id);
  if (!rows.length) return null;
  const same = rows.filter(m => m.quant === est.quant);
  let use = same.length ? same : rows;
  // the run closest in context length - speed drops as the context grows
  const near = Math.min(...use.map(m => Math.abs(Math.log2((m.context || 8192) / est.context))));
  use = use.filter(m => Math.abs(Math.log2((m.context || 8192) / est.context)) === near);
  const tps = use.map(m => m.gen_tps).sort((a, b) => a - b);
  return { gen_tokens_per_s: tps[Math.floor(tps.length / 2)], results: use.reduce((n, m) => n + (m.runs || 1), 0) > 1 ? use.reduce((n, m) => n + (m.runs || 1), 0) : 1,
           quant: use[0].quant, runtime: use[0].runtime, context: use[0].context, date: use.map(m => m.date || "").sort().pop() || null, gpu_mem_peak_gib: use[0].gpu_mem_peak_gib, prompt_tps_4k: use[0].prompt_tps_4k };
}

export function suggestions(est, model, gpu, data) {
  const out = [];
  if (est.verdict === "fits") return out;
  for (const q of ["Q4_K_M", "Q3_K_M", "Q2_K"]) {
    if (data.quants[q] >= data.quants[est.quant]) continue;
    const e = estimate(model, gpu, { context: est.context, quant: q }, data.quants);
    if (e.verdict === "fits") { out.push(`Use a smaller quantization: ${q} needs about ${e.memory_gb.total} GB (some quality loss).`); break; }
  }
  if (est.context > 4096) {
    const e = estimate(model, gpu, { context: 4096, quant: est.quant }, data.quants);
    if (e.verdict === "fits") out.push(`Use a shorter context: at 4,096 tokens it needs about ${e.memory_gb.total} GB.`);
  }
  const bigger = data.gpus.filter(g => estimate(model, g, { context: est.context, quant: est.quant }, data.quants).verdict === "fits")
    .sort((a, b) => a.vram_gb - b.vram_gb).slice(0, 3).map(g => g.name);
  if (bigger.length) out.push(`Hardware where it fits as asked: ${bigger.join(", ")}.`);
  return out;
}

export function suggestModels(gpu, opts, data) {
  const ctx = +opts.context || 8192, minTps = +opts.min_tokens_per_s || 0;
  return data.models.map(m => estimate({ ...m, matched: "known" }, gpu, { context: ctx }, data.quants))
    .filter(e => e.verdict === "fits" && e.gen_tokens_per_s >= minTps)
    .sort((a, b) => b.memory_gb.weights - a.memory_gb.weights).slice(0, 10)
    .map(e => { const ms = measuredFor(e, data.measured || []);   // (Nov 25 check) a measured speed wins over the estimate
      return { model: e.model, quant: e.quant, memory_gb: e.memory_gb.total, gen_tokens_per_s: ms ? ms.gen_tokens_per_s : e.gen_tokens_per_s,
               basis: ms ? "measured" : "estimated", ...(ms && ms.date ? { measured_date: ms.date } : {}) }; });
}
