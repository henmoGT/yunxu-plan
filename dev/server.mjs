// 本地预览/测试服务器：静态托管 web/，并把 /functions/v1/app 代理到真实路由 + 内存数据库。
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { application } from "../functions/app.mjs";
import { createFakeDb } from "./fake-db.mjs";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };

export function startServer(port = 8000, env = {}) {
  const db = createFakeDb();
  const handle = application({ db, env });
  const server = http.createServer(async (req, res) => {
    try {
      if (req.url.startsWith("/functions/v1/app")) {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const request = new Request(`http://127.0.0.1:${port}${req.url}`, {
          method: req.method,
          headers: req.headers,
          body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks),
        });
        const response = await handle({ request });
        const headers = {};
        response.headers.forEach((v, k) => { headers[k] = v; });
        res.writeHead(response.status, headers);
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      let path = normalize(req.url.split("?")[0]).replace(/^([/\\])+/, "");
      if (path === "" || path === ".") path = "index.html";
      const file = join(root, "web", path);
      if (!file.startsWith(join(root, "web"))) { res.writeHead(403); res.end(); return; }
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream" });
      res.end(data);
    } catch (error) {
      if (error?.code === "ENOENT") {
        // SPA 回退
        try {
          const data = await readFile(join(root, "web", "index.html"));
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(data);
          return;
        } catch { /* fallthrough */ }
      }
      console.error("dev server error:", error);
      res.writeHead(500);
      res.end("dev server error");
    }
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve({ server, db, port }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2]) || 8000;
  startServer(port, { ADMIN_USERNAMES: process.env.ADMIN_USERNAMES || "" }).then(({ port }) => {
    console.log(`yunxu dev server: http://127.0.0.1:${port}`);
  });
}