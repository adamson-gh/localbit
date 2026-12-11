// (Dec 11, owner: "go") the discovery files agents asked for: OpenAPI, the A2A agent card, the MCP server card - made from the
// same tool list as the MCP server, every documented path answers. node test/test_discovery.mjs
import W from "../src/worker.js";
import { API_PATHS } from "../src/discovery.js";
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) pass++; else { fail++; console.log("  FAIL", name, got === undefined ? "" : String(got).slice(0, 300)); } };
const get = async p => W.fetch(new Request("https://lb.test" + p), {}, { waitUntil() {} });
const oa = await (await get("/openapi.json")).json();
check("OpenAPI 3.1 with the JSON API's paths", oa.openapi === "3.1.0" && ["/api/check", "/api/suggest", "/api/compare", "/api/list_known", "/api/details", "/api/status", "/api/log"].every(p => oa.paths[p]), Object.keys(oa.paths));
check("check_fit's parameters come from the tool's own schema", oa.paths["/api/check"].get.parameters.filter(x => x.required).map(x => x.name).sort().join() === "hardware,model");
for (const a of ["/swagger.json", "/api/openapi.json", "/v1/openapi.json", "/.well-known/openapi.json"]) check("alias " + a, (await get(a)).status === 200);
const r = await get("/api/check?model=llama3.1:8b&hardware=RTX%203060");
check("a documented path really answers", r.status === 200 && typeof (await r.json()).answer === "string");
const ac = await (await get("/.well-known/agent-card.json")).json();
check("A2A agent card: name, the MCP url, one skill per tool, no sign-in", ac.name === "LocalBit" && /\/mcp$/.test(ac.url) && ac.skills.length >= 7 && ac.skills.some(s => s.id === "check_fit") && Object.keys(ac.securitySchemes).length === 0);
check("/.well-known/agent.json too", (await get("/.well-known/agent.json")).status === 200);
const sc = await (await get("/mcp/server-card")).json();
check("MCP server card: endpoint, transport, tools", /\/mcp$/.test(sc.endpoint) && sc.transport === "streamable-http" && sc.tools.some(t => t.name === "check_fit"));
check("every API_PATHS tool exists", Object.keys(API_PATHS).every(k => ac.skills.some(s => s.id === k)), Object.keys(API_PATHS));
console.log(`${pass}/${pass + fail} pass`);
if (fail) { console.log("DISCOVERY TESTS FAILED"); process.exit(1); }
