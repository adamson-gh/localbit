// (Nov 29, Glama: "This server hasn't shipped a release yet") bin/localbit-stdio.mjs answers MCP over stdio from the bundled data:
// initialize, tools/list, a tool call, a notification (no reply) and a bad line. node test/test_stdio.mjs
import { spawn } from "node:child_process";
let ok = 0, bad = 0;
const check = (n, c, g) => { c ? ok++ : bad++; console.log((c ? "PASS " : "FAIL ") + n + (c ? "" : "  got: " + JSON.stringify(g).slice(0, 300))); };
const p = spawn(process.execPath, [new URL("../bin/localbit-stdio.mjs", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")], { stdio: ["pipe", "pipe", "inherit"] });
let buf = "";
p.stdout.on("data", d => buf += d);
const lines = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
  { jsonrpc: "2.0", id: 2, method: "tools/list" },
  { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "check_fit", arguments: { model: "llama 3.1 8b", hardware: "rtx 4060" } } }];
p.stdin.write(lines.map(l => JSON.stringify(l)).join("\n") + "\nnot json\n");
p.stdin.end();
await new Promise(r => p.on("close", r));
const got = buf.trim().split("\n").map(l => JSON.parse(l));
check("four answers: three requests and the bad line, none for the notification", got.length === 4, got.map(g => g.id));
check("initialize names the server", got[0].result && got[0].result.serverInfo && got[0].result.serverInfo.name === "localbit", got[0]);
check("tools/list: all 10 tools", got[1].result && got[1].result.tools.length === 10, got[1]);
check("a tool call answers from the bundled data", got[2].result && /Llama 3\.1 8B on .*RTX 4060/.test(got[2].result.content[0].text), got[2]);
check("a bad line gets a parse error", got[3].error && got[3].error.code === -32700, got[3]);
console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
