import type { Store } from "../server/store.js";
import { z } from "zod";
import { ApiError, missing } from "../server/errors.js";
import { Supabase, type Tokens } from "../server/supabase.js";
import { credentials, draft, key, record } from "../server/validation.js";

function cookies(request: Request): Tokens {
  const jar = Object.fromEntries((request.headers.get("cookie") ?? "").split(/;\s*/).map(pair => pair.split("=")));
  return {access_token: jar.sc_access || "", refresh_token: jar.sc_refresh || ""};
}

function setSession(response: Response, auth?: Tokens) {
  for (const [name, value] of [["sc_access", auth?.access_token], ["sc_refresh", auth?.refresh_token]]) {
    response.headers.append("Set-Cookie", name + "=" + (value || "") + "; Path=/api; HttpOnly; SameSite=Lax; Max-Age=" +
      (value ? 2592000 : 0) + (process.env.VERCEL ? "; Secure" : ""));
  }
}
async function json(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      request.headers.get("sec-fetch-site") === "cross-site")
    throw new ApiError(403, "Use the Scentory app to make changes.");
  const raw = await request.text();
  if (raw.length > 760000) throw new ApiError(413, "Please choose a smaller photo.");
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, "Invalid request."); }
}
function jpeg(image: string) {
  return new Response(new Uint8Array(Buffer.from(image,"base64")), {headers:{"Content-Type":"image/jpeg"}});
}

async function route(req: Request, db: Store) {
  const params = new URL(req.url).searchParams;
  const action = params.get("action");
  const get = req.method === "GET";
  if (!get && req.method !== "POST") throw new ApiError(405, "Method unavailable.");
  const body = get ? undefined : await json(req);
  if (get && action === "config") return Response.json({local:db.local});
  if (get && action === "catalog") return Response.json(await db.catalog(key.parse(params.get("key"))));
  if (get && action === "photo" && params.has("key"))
    return jpeg(await db.photo(key.parse(params.get("id")), key.parse(params.get("key"))));
  if (!get && (action === "login" || action === "register")) {
    const signedIn = await db.signIn(action, credentials.parse(body));
    return Response.json({signedIn});
  }
  if (!get && action === "logout") {
    try { await db.resume(cookies(req)); await db.logout(); }
    catch (e) { if (!(e instanceof ApiError) || e.status !== 401) throw e; }
    db.session = undefined;
    const result = Response.json({ok:true});
    setSession(result);
    return result;
  }
  const account = await db.resume(cookies(req));
  if (get && action === "inventory") return Response.json({username:account.username, ...await db.inventory()});
  if (get && action === "photo") return jpeg(await db.photo(key.parse(params.get("id"))));
  if (!get && action === "add") return Response.json({id: await db.add(draft.parse(body))});
  if (!get && (action === "edit" || action === "delete")) {
    const {id, version} = record.parse(body);
    await db.change(id, version, action === "edit" ? draft.parse(body) : undefined);
    return Response.json({ok:true});
  }
  throw missing();
}

export async function serve(req: Request, local?: Store) {
  let response: Response;
  let db: Store | undefined;
  try {
    db = local ?? new Supabase();
    response = await route(req, db);
  } catch (error) {
    if (error instanceof z.ZodError) response = Response.json({error:error.issues[0].message}, {status:400});
    else if (error instanceof ApiError) response = Response.json({error:error.message}, {status:error.status});
    else response = Response.json({error:"Service unavailable. Please try again."}, {status:503});
  }
  if (db?.session) setSession(response, db.session);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Content-Type-Options","nosniff");
  return response;
}

export default { fetch: (req: Request) => serve(req) };
