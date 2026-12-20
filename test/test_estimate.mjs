// LocalBit: the estimates against what's known - the measured test machine, and sane bounds. node test/test_estimate.mjs
import fs from "fs";
import * as E from "../src/estimate.js";
const M = JSON.parse(fs.readFileSync(new URL("../data/models.json", import.meta.url))), G = JSON.parse(fs.readFileSync(new URL("../data/gpus.json", import.meta.url)));
const data = { models: M.models, quants: M.quants, gpus: G.gpus, measured: M.measured };
let ok = 0, bad = 0;
const check = (name, cond, got) => { cond ? ok++ : bad++; console.log((cond ? "PASS " : "FAIL ") + name + (cond ? "" : "  got: " + JSON.stringify(got))); };
const est = (m, g, o = {}) => E.estimate(E.findModel(m, data.models), E.findGpu(g, data.gpus), o, data.quants);
let e = est("qwen3.8:27b", "rtx 3090", { context: 16384, kv_cache: "q8_0" });
check("the test machine: memory within 0.5 GB of what Ollama reported (16.2 GB)", Math.abs(e.memory_gb.total - 16.2) <= 0.5, e.memory_gb);
check("the test machine: speed within 15% of measured (47.7 tok/s)", Math.abs(e.gen_tokens_per_s - 47.7) / 47.7 <= 0.15, e.gen_tokens_per_s);
check("an 8B model fits an 8 GB card at 8K", est("llama 3.1 8b", "rtx 4060").verdict === "fits");
check("a 70B model doesn't fit one 24 GB card", est("llama 3.3 70b", "rtx 4090").verdict === "does_not_fit");
check("a 70B model fits a 128 GB M4 Max", est("llama 70b", "m4 max").verdict === "fits");
check("more context needs more memory", est("qwen3 14b", "4090", { context: 32768 }).memory_gb.context_cache > est("qwen3 14b", "4090", { context: 4096 }).memory_gb.context_cache);
check("sliding-window layers keep the cache small (Gemma 3 vs a same-size dense model at 32K)", est("gemma3:27b", "4090", { context: 32768 }).memory_gb.context_cache < est("qwen2.5:32b", "4090", { context: 32768 }).memory_gb.context_cache);
check("a mixture-of-experts model is faster than a dense one of similar size", est("qwen3:30b", "4090").gen_tokens_per_s > est("qwen3:32b", "4090").gen_tokens_per_s);
check("Q8 needs more memory than Q4", est("qwen3 8b", "4090", { quant: "Q8_0" }).memory_gb.weights > est("qwen3 8b", "4090", { quant: "Q4_K_M" }).memory_gb.weights);
check("names: '4060 ti 16gb' is the 16 GB card, '4060 ti' alone the 8 GB one", E.findGpu("RTX 4060 Ti 16GB", data.gpus).id === "rtx-4060-ti-16" && E.findGpu("4060 ti", data.gpus).id === "rtx-4060-ti-8");
check("names: 'qwen3:30b' is the mixture-of-experts model, not Qwen3 32B", E.findModel("qwen3:30b", data.models).id === "qwen3-30b-a3b");
check("a size alone gives a generic estimate", E.findModel("some 13B model", data.models).matched === "generic");
check("memory alone gives a generic card", E.findGpu("a 12 GB card", data.gpus).vram_gb === 12);
{ const L = await import("../src/estimate.js");
  const f = q => L.findModel(q, data.models);
  check("a misspelled model name finds the known model (lama3.1 8b -> Llama 3.1 8B)", f("lama3.1 8b")?.id === "llama-3.1-8b", f("lama3.1 8b"));
  check("a typo never changes the size (llama 3.1 80b stays unknown, not 8B/70B)", !["llama-3.1-8b", "llama-3.1-70b"].includes(f("llama 3.1 80b")?.id), f("llama 3.1 80b")?.id);
  check("an invented model is still unknown", f("zephyrion 40b")?.matched === "generic"); }
// (Dec 20) Gemma 4 26B-A4B carries its own measured MoE efficiency: within 5% of the node's 137.6 tok/s, and the shared figure still applies to others
{ const g4 = est("gemma4-26b-a4b", "rtx 3090", { context: 16384 });
  check("Gemma 4 26B-A4B on the 3090: within 5% of measured (137.6 tok/s)", Math.abs(g4.gen_tokens_per_s - 137.6) / 137.6 <= 0.05, g4.gen_tokens_per_s);
  const m = E.findModel("gemma4-26b-a4b", data.models), g = E.findGpu("rtx 3090", data.gpus);
  check("moe_eff is used: without it the estimate is faster", E.estimate({ ...m, moe_eff: undefined }, g, { context: 16384 }, data.quants).gen_tokens_per_s > g4.gen_tokens_per_s); }
console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
