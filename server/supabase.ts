import { createHash } from "node:crypto";
import type { Credentials } from "./validation.js";
import type { Scent, Draft, Listing } from "../shared/model.js";
import { identity } from "../shared/model.js";
import { ApiError, conflict, missing, unauthorized } from "./errors.js";

export type Tokens = {access_token: string; refresh_token: string};
type AuthUser = { id:string; email:string; user_metadata?:{ username?:string } };
type Account = { id:string; username:string };

// Supabase's password provider requires an email-shaped ID. A fixed-length
// alias also supports Khmer usernames without collecting a contact address.
function loginAlias(username:string) {
  return createHash("sha256").update(username).digest("hex") + "@accounts.scentory.invalid";
}
function account(user: AuthUser): Account {
  const username = user.user_metadata?.username;
  if (typeof username !== "string" || user.email !== loginAlias(username)) throw unauthorized();
  return {id:user.id,username};
}
const setupRequired = () => new ApiError(503, "Username sign-in needs Supabase email confirmation turned off.");
type Row = Pick<Scent,"id" | "version" | "quantity"> & {data: Omit<Scent, "id" | "version" | "quantity">};

export class Supabase {
  url: string;
  key: string;
  token = "";
  session?: Tokens;
  local: boolean;
  constructor() {
    this.url = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
    this.key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "";
    if (!this.url || !this.key) throw new ApiError(503, "Connect Supabase to start Scentory.");
    this.local = !process.env.VERCEL && ["127.0.0.1", "localhost"].includes(new URL(this.url).hostname);
  }
  private async request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const response = await fetch(this.url + path, {
      method, headers: {
        apikey: this.key,
        ...(this.token && { Authorization: "Bearer " + this.token }),
        "Content-Type": "application/json",
        ...(method === "DELETE" || method === "PATCH" ? { Prefer: "return=representation" } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.text();
    if (!response.ok) {
      if (response.status === 429) throw new ApiError(429, "Too many attempts. Please try again later.");
      if (response.status >= 500) throw new ApiError(502, "Supabase is unavailable. Please try again.");
      if (path.startsWith("/auth/")) {
        if (result.includes("email_not_confirmed") || result.includes("email_address_not_authorized")) throw setupRequired();
        if (result.includes("user_already_exists") || result.includes("email_exists") || response.status === 409)
          throw new ApiError(409, "That username is taken. Try signing in or choose another.");
        if (path.includes("signup")) throw new ApiError(400, "Could not create your account. Try signing in or use a stronger password.");
        throw new ApiError(401, "Incorrect username or password.");
      }
      if (response.status === 409) throw conflict();
      if (response.status === 401 || response.status === 403) throw unauthorized();
      if (result.includes('"23514"')) throw new ApiError(400, "Check your scent details and combined quantity.");
      throw new ApiError(502, "Database request failed. Check the Scentory migration.");
    }
    return JSON.parse(result || "null") as T;
  }
  private rpc<T>(name: string, args: object = {}) {
    return this.request<T>("/rest/v1/rpc/" + name, "POST", args);
  }
  async signIn(mode: "login" | "register", {username,password}: Credentials) {
    const route = mode === "login" ? "token?grant_type=password" : "signup";
    const result = await this.request<Tokens & {user: AuthUser}>("/auth/v1/" + route, "POST", {
      email:loginAlias(username), password,
      ...(mode === "register" ? {data:{username}} : {})
    });
    if (!result.access_token) throw setupRequired();
    account(result.user);
    this.session = result;
    this.token = result.access_token;
    return true;
  }
  async resume({access_token, refresh_token}: Tokens): Promise<Account> {
    this.token = access_token;
    try {
      if (this.token) return account(await this.request<AuthUser>("/auth/v1/user"));
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) throw e;
    }
    if (!refresh_token) throw unauthorized();
    this.token = "";
    const auth = await this.request<Tokens & {user: AuthUser}>("/auth/v1/token?grant_type=refresh_token", "POST", {refresh_token});
    this.session = auth;
    this.token = auth.access_token;
    return account(auth.user);
  }
  async logout() { await this.request("/auth/v1/logout?scope=local", "POST"); }
  async inventory() {
    const catalog = await this.rpc<string>("my_catalog");
    const items: Scent[] = [];
    const pageSize = 100;
    for (;;) {
      const rows = await this.request<Row[]>("/rest/v1/scents?select=id,data,quantity,version&order=created_at.desc,id.asc&limit=" + pageSize + "&offset=" + items.length);
      for (const {id, data, quantity, version} of rows) items.push({...data, id, quantity, version});
      if (rows.length < pageSize) break;
    }
    return {catalog, items};
  }
  async add(draft: Draft) {
    const {quantity, photo, ...data} = draft;
    if (!photo && data.signature) throw new ApiError(400, "Select your photo again.");
    return this.rpc<string>("add_scent", {p_identity: identity(draft), p_data: data, p_quantity: quantity, p_photo: photo ?? null});
  }
  async change(id: string, version: number, draft?: Draft) {
    const {quantity, photo, ...data} = draft ?? {};
    const path = "/rest/v1/scents?select=id&id=eq." + id + "&version=eq." + version;
    const result = await this.request<{id:string}[]>(path, draft ? "PATCH" : "DELETE",
      draft ? { identity_key: identity(draft), quantity, data, photo, version: version + 1 } : undefined);
    if (!result.length) throw conflict();
  }
  async catalog(key: string) {
    const items = await this.rpc<Listing[] | null>("read_catalog", {p_key: key});
    if (!items) throw missing();
    return items;
  }
  async photo(id: string, catalog?: string) {
    const image = catalog
      ? await this.rpc<string>("read_catalog_photo", {p_key: catalog, p_id: id})
      : (await this.request<{photo: string}[]>("/rest/v1/scents?select=photo&id=eq." + id))[0]?.photo;
    if (!image) throw missing();
    return image;
  }
}
