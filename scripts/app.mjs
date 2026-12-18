import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { serve } from "../build/api/scentory.js";
import { LocalStore } from "../build/server/sqlite.js";

const root = resolve("dist");
const types = {".html":"text/html", ".css":"text/css", ".js":"text/javascript"};

export async function app(request, db) {
  const url = new URL(request.url);
  if (url.pathname === "/api/scentory") {
    const origin = request.headers.get("origin");
    if (origin && url.origin !== origin) return new Response("Invalid origin", {status:403});
    return serve(request, db && new LocalStore(db));
  }
  const path = resolve(root, url.pathname === "/" ? "index.html" : "." + url.pathname);
  const type = types[extname(path)];
  if (type && path.startsWith(root + sep) && request.method === "GET") {
    try {
      return new Response(await readFile(path), {headers:{
        "Content-Type":type + "; charset=utf-8",
        "Cache-Control":"no-cache", "X-Content-Type-Options":"nosniff",
        "Referrer-Policy":"no-referrer", "X-Frame-Options":"DENY"
      }});
    } catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  return new Response("Not found", {status:404});
}
