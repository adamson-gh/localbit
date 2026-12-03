// LocalBit: "API or your own card?" - what generating with a model costs on a card in electricity, against the same model's
// hosted API price, and when the card pays for itself. (Dec 3, 2026, David: "go ahead and build it" - the rule read back at 00:04.)
// Output tokens only (that's what a card spends its time on). Every number says where it came from; the API often wins, and
// the answer says so.

export const ELECTRICITY = { cents_per_kwh: 18.2, source: "U.S. EIA Short-Term Energy Outlook, 2026 average U.S. residential price" };
const RATED_SHARE = 0.85;   // a card generating draws less than its rated board power: the RTX 3090 node measured ~291 W of 350 W

// the measured power while generating, for this model on this card (median of the node's runs), else null
export function measuredWatts(modelId, gpuId, measured) {
  const w = (measured || []).filter(r => r.model === modelId && r.gpu === gpuId && r.power_w > 0).map(r => r.power_w).sort((a, b) => a - b);
  return w.length ? w[Math.floor(w.length / 2)] : null;
}

const money = v => v >= 100 ? "$" + Math.round(v).toLocaleString("en-US") : "$" + (v >= 1 ? v.toFixed(2) : v.toFixed(3).replace(/0$/, ""));
const big = n => n >= 1e9 ? (n / 1e9).toFixed(1).replace(/\.0$/, "") + " billion" : Math.round(n / 1e6).toLocaleString("en-US") + " million";

// e: the estimate (or a measured speed); price: {output_per_m, input_per_m, source_id, last_seen}; opts: card_price, electricity_cents
export function compare({ model, gpu, tps, tpsBasis, measured, price, opts = {} }) {
  if (!price || !(tps > 0) || gpu.cards > 1) return null;
  const mw = measuredWatts(model.id, gpu.id, measured);
  const watts = mw || (gpu.board_power_w ? Math.round(gpu.board_power_w * RATED_SHARE) : null);
  const wattsBasis = mw ? "measured" : gpu.board_power_w ? `estimated from its rated ${gpu.board_power_w} W` : null;
  const cents = +opts.electricity_cents > 0 ? +opts.electricity_cents : ELECTRICITY.cents_per_kwh;
  const centsBasis = +opts.electricity_cents > 0 ? "your rate" : "U.S. average (EIA)";
  const api = price.output_per_m;
  const data = { api_output_per_m: api, api_input_per_m: price.input_per_m, api_source: "OpenRouter listed price", api_model: price.source_id,
                 api_price_seen: price.last_seen, tokens_per_s: tps, tokens_per_s_basis: tpsBasis, watts, watts_basis: wattsBasis,
                 electricity_cents_per_kwh: cents, electricity_basis: centsBasis, local_output_per_m: null, saving_per_m: null, break_even_tokens: null };
  const lines = [`API or your own card (output tokens): the same model hosted costs ${money(api)} per million (OpenRouter's listed price for ${price.source_id}, checked ${price.last_seen}).`];
  if (!watts) {
    lines.push("This card's power draw isn't known to LocalBit yet, so the electricity cost can't be worked out.");
    return { lines, data };
  }
  const hoursPerM = 1e6 / tps / 3600, local = watts / 1000 * hoursPerM * cents / 100;
  data.local_output_per_m = Math.round(local * 1000) / 1000;
  lines.push(`On ${gpu.name}: about ${money(local)} per million in electricity (${watts} W ${mw ? "measured" : wattsBasis}, ${tps} tokens/s ${tpsBasis}, ${cents}¢/kWh ${centsBasis}).`);
  if (api <= local) {
    lines.push("Here the hosted API costs less than the electricity alone - on this model, at these prices, the card never pays for itself. It still buys you privacy and offline use.");
    return { lines, data };
  }
  const saving = api - local; data.saving_per_m = Math.round(saving * 1000) / 1000;
  const card = +opts.card_price;
  if (card > 0) {
    const tokens = card / saving * 1e6; data.break_even_tokens = Math.round(tokens);
    const days = tokens / tps / 3600 / 8;
    lines.push(`Saving ${money(saving)} per million: a ${money(card)} card pays for itself after about ${big(tokens)} output tokens - about ${days >= 365 ? (days / 365).toFixed(1) + " years" : Math.round(days) + " days"} of generating 8 hours a day.`);
  } else {
    lines.push(`Saving ${money(saving)} per million output tokens - give card_price for when the card pays for itself.`);
  }
  return { lines, data };
}
