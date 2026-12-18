import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { httpHandler } from "./http.mjs";
import { openLocal } from "../build/server/sqlite.js";

const port = Number(process.env.PORT || 3000);
mkdirSync(".data", {recursive:true,mode:0o700});
const remote = !!(process.env.SUPABASE_URL || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY);
const db = remote ? undefined : openLocal(".data/scentory.sqlite");

const server = createServer(httpHandler(port, db));
server.on("error",error=>{
  console.error(error.code === "EADDRINUSE"
    ? "Port "+port+" is busy. Set PORT to another local port and try again."
    : "Could not start Scentory. " + error.message);
  process.exitCode=1;
});
server.listen(port,"127.0.0.1",() => {
  console.log("Scentory • http://localhost:" + port + " • " + (db ? "local SQLite" : "Supabase"));
});
