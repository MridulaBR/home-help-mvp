// Local dev server: serves public/ and routes POST /api/chat to the same handler Vercel runs.
// Usage: node dev-server.js   (reads .env; never commit .env)
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(path.dirname(fileURLToPath(import.meta.url))); // so paths work from any folder

for (const f of [".env"]) {
  for (const line of fs.existsSync(f) ? fs.readFileSync(f, "utf8").split(/\r?\n/) : []) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const { default: chat } = await import("./api/chat.js");

const PORT = Number(process.env.PORT || 3100);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

http.createServer(async (req, res) => {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); };
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/chat") {
    let body = "";
    for await (const chunk of req) { body += chunk; if (body.length > 40000) break; }
    try { req.body = JSON.parse(body || "{}"); } catch { req.body = {}; }
    return chat(req, res);
  }
  let p = path.normalize(path.join("public", decodeURIComponent(url.pathname)));
  if (!p.startsWith("public")) return res.status(403).end();
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, "index.html");
  if (!fs.existsSync(p)) return res.status(404).end("Not found");
  res.setHeader("Content-Type", TYPES[path.extname(p)] || "application/octet-stream");
  fs.createReadStream(p).pipe(res);
}).listen(PORT, () => console.log(`Home Help Agent running at http://localhost:${PORT}`));
