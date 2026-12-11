// (Dec 11, owner: "go") the discovery files agents looked for and didn't find (this week: OpenAPI 109 times, an A2A agent card 95,
// an MCP server card 41). All three are made from the same tool list the MCP server serves, so they can't drift from it.

// the MCP tools that also have a plain GET endpoint (query parameters = the tool's arguments)
export const API_PATHS = { check_fit: "/api/check", suggest_models: "/api/suggest", compare_setups: "/api/compare", list_known: "/api/list_known",
  get_details: "/api/details", get_status: "/api/status", get_node_log: "/api/log" };

const PARAM_TYPE = t => (t === "integer" || t === "number" || t === "boolean") ? t : "string";

/** OpenAPI 3.1 for the read-only JSON API. */
export function openapi(tools, site, version) {
  const paths = {};
  for (const t of tools) {
    const p = API_PATHS[t.name];
    if (!p) continue;
    const props = (t.inputSchema && t.inputSchema.properties) || {}, req = new Set((t.inputSchema && t.inputSchema.required) || []);
    paths[p] = { get: { operationId: t.name, summary: t.title || t.name, description: t.description,
      parameters: Object.entries(props).map(([name, s]) => ({ name, in: "query", required: req.has(name), description: s.description || "",
        schema: { type: PARAM_TYPE(s.type), ...(s.enum ? { enum: s.enum } : {}) } })),
      responses: { 200: { description: "The answer as text (answer) plus structured fields.", content: { "application/json": { schema: { type: "object", properties: { answer: { type: "string" } } } } } },
        404: { description: "Unknown model or hardware - the answer lists the closest known names." } } } };
  }
  paths["/api/models"] = { get: { operationId: "list_models", summary: "Every model LocalBit knows", responses: { 200: { description: "Models with size", content: { "application/json": {} } } } } };
  paths["/api/hardware"] = { get: { operationId: "list_hardware", summary: "Every card and Mac LocalBit knows", responses: { 200: { description: "Hardware with memory and bandwidth", content: { "application/json": {} } } } } };
  paths["/api/measured"] = { get: { operationId: "measured", summary: "Measured speeds from the test node (CC BY 4.0)", responses: { 200: { description: "Measurements", content: { "application/json": {} } } } } };
  return { openapi: "3.1.0",
    info: { title: "LocalBit", version, summary: "Local AI models, checked against your hardware",
      description: "Will this model run on this graphics card or Mac? Memory needed and estimated speed, measured where LocalBit has run it. Read-only, no key. The same tools are served over MCP at " + site + "/mcp.",
      license: { name: "Code MIT, data CC BY 4.0", url: site + "/about" } },
    servers: [{ url: site }], paths };
}

/** A2A agent card (/.well-known/agent-card.json). */
export function agentCard(tools, site, version) {
  return { protocolVersion: "0.3.0", name: "LocalBit", version, url: site + "/mcp", preferredTransport: "JSONRPC",
    description: "Checks whether a local AI model fits a graphics card or Mac: memory needed, estimated speed, measured results where available. Read-only; no account or key.",
    provider: { organization: "LocalBit", url: site }, documentationUrl: site + "/docs", iconUrl: site + "/logo.svg",
    capabilities: { streaming: false, pushNotifications: false }, defaultInputModes: ["text/plain", "application/json"], defaultOutputModes: ["text/plain", "application/json"],
    securitySchemes: {}, security: [],
    additionalInterfaces: [{ url: site + "/mcp", transport: "MCP (streamable HTTP)" }, { url: site + "/openapi.json", transport: "HTTP+JSON (OpenAPI)" }],
    skills: tools.map(t => ({ id: t.name, name: t.title || t.name, description: t.description, tags: ["local-ai", "hardware", "llm"],
      ...(API_PATHS[t.name] ? { examples: [site + API_PATHS[t.name] + (t.name === "check_fit" ? "?model=llama3.1:8b&hardware=RTX%203060" : "")] } : {}) })) };
}

/** MCP server card (/.well-known/mcp/server-card.json, /mcp/server-card). */
export function serverCard(tools, site, version, protocols) {
  return { name: "LocalBit", version, description: "Will this AI model run on this hardware? Memory needed and estimated speed.",
    endpoint: site + "/mcp", transport: "streamable-http", protocol_versions: protocols, authentication: "none",
    tools: tools.map(t => ({ name: t.name, title: t.title, description: t.description })), documentation: site + "/docs", website: site };
}
