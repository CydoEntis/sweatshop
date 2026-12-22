import { createServer } from "node:http"; import { readFileSync, existsSync, statSync } from "node:fs"; import { join, extname } from "node:path";
const [dir, port] = process.argv.slice(2);
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm" };
createServer((q, r) => { let p = join(dir, decodeURIComponent(q.url.split("?")[0])); if (!existsSync(p) || statSync(p).isDirectory()) p = join(dir, "index.html"); r.setHeader("content-type", T[extname(p)] ?? "application/octet-stream"); r.end(readFileSync(p)); }).listen(+port);
