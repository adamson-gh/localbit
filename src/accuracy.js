// (Dec 5, owner: "Yes") LocalBit's estimates checked against every real result it has - the RTX 3090 node's measurements and accepted
// community ones - published on /about, and the "likely range" shown with each estimate set from that record (the middle 80% of
// measured/estimated) instead of a fixed +/-15%. The estimate formula itself is never changed here: a fix to it goes to the owner first.
import { estimate } from "./estimate.js";

export const MIN_RESULTS = 20;   // fewer than this: keep the old +/-15% range
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); if (!s.length) return null; const i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
const r2 = x => Math.round(x * 100) / 100;

/** Pure. rows: [{model, gpu, quant, context, gen_tps, source?}] (node and community); models/gpus as in the data files. */
export function record(rows, models, gpus, quants = {}, oldRange = [0.85, 1.15]) {
  const pairs = [];
  for (const r of rows || []) {
    const m = models.find(x => x.id === r.model), g = gpus.find(x => x.id === r.gpu);
    if (!m || !g || !(+r.gen_tps > 0)) continue;
    const e = estimate(m, g, { context: r.context, quant: r.quant }, quants);
    if (!(e.gen_tokens_per_s > 0)) continue;
    pairs.push({ ratio: +r.gen_tps / e.gen_tokens_per_s, moe: !!m.active_b, spill: e.verdict === "does_not_fit", community: r.source === "community" || r.community === true });
  }
  const n = pairs.length, ratios = pairs.map(p => p.ratio), off = ratios.map(x => Math.abs(Math.log(x)));
  const res = { results: n, community: pairs.filter(p => p.community).length, median_off_pct: n ? Math.round((Math.exp(q(off, 0.5)) - 1) * 100) : null,
                inside_old_range: pairs.filter(p => p.ratio >= oldRange[0] && p.ratio <= oldRange[1]).length, range: null, weak: [] };
  if (n >= MIN_RESULTS) {
    const lo = Math.min(0.95, q(ratios, 0.1)), hi = Math.max(1.05, q(ratios, 0.9));
    res.range = [r2(lo), r2(hi)];
    res.inside_range = pairs.filter(p => p.ratio >= res.range[0] && p.ratio <= res.range[1]).length;
  }
  const moe = pairs.filter(p => p.moe).map(p => p.ratio), spill = pairs.filter(p => p.spill).map(p => p.ratio);
  if (moe.length >= 3 && q(moe, 0.5) >= 1.25) res.weak.push(`mixture-of-experts models have run about ${r2(q(moe, 0.5))}x faster than estimated (${moe.length} results)`);
  if (moe.length >= 3 && q(moe, 0.5) <= 0.8) res.weak.push(`mixture-of-experts models have run slower than estimated (about ${r2(q(moe, 0.5))}x, ${moe.length} results)`);
  if (spill.length) res.weak.push(`models that don't fit and spill into system memory are the least certain (${spill.length} result${spill.length === 1 ? "" : "s"}, off by up to ${r2(Math.max(...spill.map(x => Math.max(x, 1 / x))))}x)`);
  return res;
}

// (Dec 6, owner: "yes") speed estimates switched to the start of a conversation (how the node measures) and the NVIDIA constant was
// re-fit; the record before the change, kept for the comparison
export const BEFORE = { date: "Dec 6, 2026", median_off_pct: 12, results: 46,
  note: " Speed estimates are for the start of a conversation, as the test machine measures them; each says how far it slows as the conversation fills the window. Before that change (Dec 6, 2026) they were typically 12% off across the same 46 results. This updates as new results come in." };
/** The /about paragraph. */
export function aboutHtml(a, esc = s => s) {
  if (!a || !a.results) return "";
  const range = a.range ? ` The likely range shown with each estimate is set from this record - about 8 in 10 real results land inside it (${a.inside_range} of ${a.results}; it runs from ${Math.round(a.range[0] * 100)}% to ${Math.round(a.range[1] * 100)}% of the estimate).` : "";
  return `<h2>How close the estimates are</h2><p>Compared with ${a.results} real results${a.community ? ` (${a.community} from the community)` : " from LocalBit's test machine"}, speed estimates have typically been ${a.median_off_pct}% off.${range}${a.weak.length ? " Known weak spots: " + a.weak.map(esc).join("; ") + "." : ""} ${BEFORE.note}</p>`;
}
