# Changelog

## Unreleased

## 0.5.5 - 2026-12-23
- LocalBit's address is now https://localbit.localsignals.org (MCP: /mcp). Pages on the old workers.dev address forward there; its /mcp and API keep answering for agents set up before the move.
- Gemma 4 26B-A4B speed estimates were 11-13% too fast on the RTX 3090 at every context (the shared MoE efficiency, 0.65, is a fit across all MoE models). A model can now carry its own measured MoE efficiency (`moe_eff` in data/models.json); Gemma 4 26B-A4B's is 0.57, fit on the node's three measurements - its estimates are now within 1% of them. Other cards use the same figure for it.
- Speed estimates re-fit on the 43 measured results that fit in memory: each token now also has a fixed cost (about 1.4 ms) on top of the memory-bandwidth time, with NVIDIA efficiency 0.81 and MoE 0.65. Small models were estimated too fast (llama-3.2-3b +40%) and large ones too slow; the median miss goes from 9.6% to 5.7%, and misses over 10% from 17 to 9.
- Owner stats: liveness and directory checkers and bots (liveness, catalog, directory, index, census, bot, livecheck, free-test in the caller's name) count as probes, not real questions - the same rule as Local Signals.
- Discovery files agents looked for (this week: OpenAPI 109 times, an A2A agent card 95, an MCP server card 41): `/openapi.json` (also /swagger.json, /api/openapi.json, /v1/openapi.json, /.well-known/openapi.json), `/.well-known/agent-card.json` (and agent.json) and `/.well-known/mcp/server-card.json` (and /mcp/server-card). All three are made from the MCP server's own tool list. llms.txt lists them.
- The test node shares the graphics card politely: while measuring it holds a small lock file (program name, model, time; %LOCALAPPDATA%\\gpu_card.lock, LOCALBIT_CARD_LOCK to override) and skips the night when another program holds it. A lock older than 3 hours is ignored.
- Accessibility: links inside text are underlined (they were blue on grey alone - too close to see for low vision or color blindness), and the home page's headings no longer skip a level. An automated WCAG 2.1 AA check (axe) of the home, check, compare and test pages finds nothing else.
- The RTX 3090 node now measures only models that could replace its owner's assistant model (Gemma 4 26B today, the one to beat) - see bench/approved.txt. Other models are estimated from their published specs; their earlier measurements stay, with their dates.
- CellGemma E4B (Google DeepMind, Dec 1, 2026): sized from its model card - 8B with embeddings, 4.5B effective, BF16 by default (Google's weights), 16K context. Answers say it is a research model, not a chat model: it writes a ranked list of genes, up to 8,192 tokens per answer, runs with Transformers or vLLM rather than Ollama, and is not for medical use. A model can now carry a `note` shown with its answers, and `active_label` names what its smaller active size means (Gemma 4 E4B: per-layer embeddings, not mixture of experts).
- Speed estimates are for the start of a conversation - how LocalBit's test machine measures - and say how far the speed drops as the conversation fills the context window ("slowing to about X tokens/s as it fills the 32,768-token window"; JSON `gen_tokens_per_s_full_window`). Before, every estimate assumed a half-full window, so they ran ~10% high at 4K and ~15% low at 32K (up to 1.7x low for Qwen3 30B-A3B, whose cache is large next to its active weights). The NVIDIA efficiency constant was re-fit on the node's results (0.82 -> 0.74). Across the 46 results: typically 8% off (was 12%); the likely range is now 83-113% of the estimate.
- How close the estimates are: speed estimates are checked against every real result (the RTX 3090 node's measurements and accepted community ones) and the record is on /about - typically 12% off across 46 results so far. The "likely range" shown with each estimate now comes from that record (the middle 80% of measured vs estimated - currently 85% to 125% of the estimate) instead of a fixed +/-15%, which only 32 of 46 results landed inside. Weak spots are named when the record shows them. The estimate formula itself is unchanged.
- API or your own card: `check_fit` adds what the same model costs from a hosted API (OpenRouter's listed price) against the card's electricity (measured power where the node ran it, else 85% of the card's rated board power; U.S. average or your own rate), and - with `card_price` - when the card pays for itself; says when the API is cheaper. New tool `cost_compare`.
- Hosted prices kept as a history: a daily scheduled run reads OpenRouter's public model list and saves a price only when it changes (`api_price`); a broken list is recorded as "couldn't read" and writes nothing (`collector_runs`). Owner-only `/collectors`. Migration: `migrations_2026-12-03_api_price.sql`.
- Cards carry their rated board power (`board_power_w`, maker's spec, not measured).
- A family asked in a size it doesn't come in ("llama 3.3 11B") says which sizes it does come in before the rough estimate.
- Models that are announced or too big for a home card (Qwen 4) get a plain answer with its source instead of "unknown" (`not_local` in data/models.json).
- /stats?brief=1: the week by day, the top agents and the reports in three queries - the owner's home screen used the full /stats (about 20 passes over the week's calls) and pushed the free plan's daily D1 reads to 92%.
- CI installs requests before the tests (the bench test failed on GitHub's runner without it).
- Two more models: Gemma 4 26B-A4B (gemma4:26b) and Qwen3 30B-A3B Instruct 2507. The memory estimate handles Gemma 4's cache layout: its sliding-window layers have their own KV head count (kv_heads_swa) and its global layers keep one shared tensor for K and V (k_eq_v).
- The test node never removes the machine owner's assistant model after a test, even when the node downloaded it.
- A speed result marked off the card while the card's memory held the whole file (the under-reported-size case, from before that check) is measured again instead of counting as done.
- The worker test's "data as of" check follows whichever of the card and model files was updated last.

## 0.5.1 - 2026-11-28
- LocalBit runs over stdio too (bin/localbit-stdio.mjs, and a Dockerfile): the same tools answered from the bundled data, no network. glama.json names the maintainer.
- Pages write dates out (November 29, 2026); tool answers, llms.txt, JSON and the "what an agent receives" box keep YYYY-MM-DD. "Runs nightly" / "tested nightly" removed. The check and compare boxes suggest model and card names as you type. The test page's subtitle is shorter.
- Test script 4 and the node: a model whose loaded size Ollama under-reports (Gemma 4 26B: 0.9 GB of 18 GB) counts as on the card when the card's memory in use holds the whole file - it was wrongly shown as mostly in system memory.
- The home page's first lines tell an agent how to build the answer's address (/check?model=X&hardware=Y, plus suggest and details). The fresh-agent test's page reader turns &amp; and &lt; into their characters, as real readers do.
- The test node checks how much of a model is on the card against its size on disk (as the test script does), re-measures older speed results that may have run partly off the card, and publishes the newest day's runs for each model - Gemma 4 E4B is re-measured (about 194 tokens/s fresh, published as 146).
- DeepSeek R1 Distill Qwen 14B (deepseek-r1:14b) has its own entry, so the node's measurements of it are published.
- Tool descriptions: report_issue says it returns a receipt and points to submit_result for full measurements, its problem values are explained; list_known's kind and get_test_kit's return are described.
- Three more models measured on the RTX 3090: Mistral Small 24B, Gemma 3 27B, Qwen3 30B-A3B. A quality check with two or more whole question groups at zero (the answers didn't come through) is held back rather than published - Qwen3 30B-A3B's first check is held for a re-run.
- The quality check grades the answer after a model's think block, asks once more with room when a reply is cut off inside one, and re-runs a check whose whole groups came back at zero.
- The nightly publisher holds back measurements of a model LocalBit has no entry for (named in the night's problems) instead of publishing them under the raw Ollama tag.
- Test script 3: the GPU share is checked against the model's size on disk too - Ollama's llama.cpp runner can leave the layers it keeps on the processor out of its loaded size and report "100% GPU" for a model that's mostly on the processor.
- Each test result now records how much of the model sat in graphics memory (`gpu_pct`, 0-100) beside the speed, not just yes/no; a spilled result says e.g. "78% on GPU". Apple Silicon shares one memory and always reads 100. Test script version 2.
- The /test page and get_test_kit give a Windows Command Prompt line beside the PowerShell one (the PowerShell line fails in Command Prompt).

## 0.5.0 - 2026-11-27
- Tool names follow verb_noun: compare -> compare_setups, node_log -> get_node_log (the old names still answer, unlisted).
- list_known takes query, limit and offset (filter and pages, with total and next_offset).
- submit_result and report_issue return a random receipt; new get_status(receipt) says accepted / held for review, or received / fixed / closed.

## 0.4.1 - 2026-11-26
- Added the RTX 4070 Ti (12 GB, 504 GB/s).
- A misspelled model name ("lama3.1 8b") now finds the known model - only when every number matches.
- `/api/list_known` works as an address (a newcomer agent guessed it).
- An unknown model's answer now opens by saying LocalBit doesn't know it (a small model took the size-only estimate as real).
- The home page shows how to ask by address, for agents that can only read pages.
- Phone layout: the menu wraps and long addresses break instead of pushing the page off screen; a phone-width browser test checks every page.
- Contributor experience: copy-paste commands for Mac/Linux (python3) and Windows; the result's page lists it immediately (link printed by the script); community count on the home and test pages; on Windows, AMD/Intel cards are detected and confirmed against LocalBit's card list.
- New title, "Local AI models, checked against your hardware"; shorter copy across pages; result pages titled "<model> on <card>" (the question form stays in page titles for search).
- Test page: one copyable line for the visitor's own system, short script address /t.py, "ask your AI assistant" option (agents run --dry-run, show the user, then submit_result).
- Suggest page (/suggest, linked in every footer): one box, no email; stored with reports as "suggestion", links and emails removed, bots caught by a hidden field.
- Owner stats: real questions counted apart from monitoring probes, crawlers and the owner's own test; unknown models/cards from real callers listed separately from size-only answers.
- A model family asked without a size ("Qwen 2.5 on an RTX 4070") gets every size at once and the largest that fits, instead of "ask again"; check_fit's output schema now lists the community basis.
- Test script (from the owner's own run): embedding models left out of the list; a model Ollama can't run gets a plain message, not a traceback; other loaded models are named and can be unloaded first (the node measures with nothing else loaded); the model is loaded before timing; the Windows line runs from the temp folder.
- Test script shows its work: numbered steps (hardware and how it was read, Ollama, getting ready, writing speed per context with a live bar as the model writes, reading speed), what each number means, a results summary, and after sharing how the result compares with LocalBit's estimate. Plain output when not in a terminal. Ends with a readable list of what would be sent (exact data with --json) and a closing block: what happened, the headline number, and where to go next.
- Fresh-agent test: 14 questions, graded against LocalBit's own numbers; runs nightly.

## 0.4.0 - 2026-11-26
- Contributions: a 3-minute test (`/test`, `/test.py`, `/recipe.json`) measures a model on your own machine with the node's recipe, shows exactly what it would send and asks first.
- New tools: `get_test_kit`, `submit_result` (checked against the estimate; plausible results published as community, others flagged), `get_details` (full specs plus node and community measurements).
- Answers use community results where the node hasn't measured, labelled unverified, and invite a test where nothing is measured yet.
- Stats show which formats agents use and look for.

## 0.3.0 - 2026-11-25
- Several cards ("2x RTX 3090") add up their memory; answers note the split across cards.
- A context past a model's published maximum is warned about first; Qwen past 32K notes long-context (YaRN) settings.
- Estimates carry a likely range (about ±15%, from how far estimates have been from the node's measurements).
- Every answer links a page to cite (`source_url`); tools declare their output (`outputSchema`).
- New tools: `compare` (two models or two setups) and `node_log` (latest readings); pages `/compare`, `/log`, RSS `/log.rss`.
- Unknown names get the closest known ones; Macs are recognised by chip; 21 more cards; `list_known` gives ids and sizes.
- A quality check: 60 script-graded questions (math, instructions, facts, code), shown as Quality.
- Reliability: an error log, turned-away requests counted, nightly backups, replay of real questions before deploying,
  runs partly off the graphics card left out, re-measuring after runtime updates.

## 0.2.0 - 2026-11-25
- `report_issue` and a report form; `/about` (operator, privacy, CC BY 4.0 data license); `/api/measured`; rate limits.
- Answers say how current the data is.

## 0.1.0 - 2026-11-25
- First release: `check_fit`, `suggest_models`, `list_known`; estimates from model design and card specs; the first RTX 3090 measurement.
