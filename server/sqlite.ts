import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Tokens } from "./supabase.js";
import type { Credentials } from "./validation.js";
import type { Store } from "./store.js";
import type { Draft, Scent } from "../shared/model.js";
import { asListing, identity } from "../shared/model.js";
import { ApiError, conflict, missing, unauthorized } from "./errors.js";

const derive = promisify(scrypt);
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
type Row = { id:string; data:string; quantity:number; version:number };
function unpack({id, data, quantity, version}: Row): Scent {
  return {...JSON.parse(data), id, quantity, version};
}

export function openLocal(path: string) {
  const db = new DatabaseSync(path);
  db.exec(`
    pragma journal_mode = WAL;
    pragma busy_timeout = 3000;
    create table if not exists users(
      id text primary key, username text unique not null, salt text not null, hash blob not null,
      catalog text unique not null
    );
    create table if not exists sessions(
      digest text primary key, owner text not null references users(id), expires integer not null
    );
    create table if not exists scents(
      id text primary key, owner text not null references users(id), identity text not null,
      data text not null, quantity integer not null check(quantity between 1 and 99999),
      version integer not null default 1, photo text, unique(owner, identity)
    );
    create index if not exists by_owner on scents(owner);
  `);
  migrateUsernames(db);
  return db;
}

// Preserve user IDs, passwords, sessions and catalog links from email-based installations.
function migrateUsernames(db: DatabaseSync) {
  db.exec("begin immediate");
  try {
    if (db.prepare("pragma table_info(users)").all().some(column=>column.name==="email")) {
      const accounts = db.prepare("select id, email from users order by rowid").all();
      db.exec("alter table users rename column email to username");
      const update = db.prepare("update users set username=? where id=?");
      const used = new Set<string>();
      for (const row of accounts) {
        const base = String(row.email).split("@")[0].toLowerCase().normalize()
          .replace(/[^\p{L}\p{M}\p{N}._-]/gu,"_").replace(/^[^\p{L}\p{N}]+/u,"") || "user";
        const chars = Array.from(base);
        let username = chars.slice(0,32).join("");
        for (let n=2; used.has(username); n++) {
          const suffix = "_" + n;
          username = chars.slice(0,32-suffix.length).join("") + suffix;
        }
        update.run(username,row.id);
        used.add(username);
      }
    }
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

// Each request gets its own session state. The connection lives for the server's lifetime.
export class LocalStore implements Store {
  local = true;
  session?: Tokens;
  private owner = "";
  private token = "";
  private db: DatabaseSync;
  constructor(db: DatabaseSync) { this.db = db; }

  async signIn(mode: "login" | "register", {username,password}: Credentials) {
    const user = this.db.prepare("select id,salt,hash from users where username=?").get(username) as
      {id:string; salt:string; hash:Uint8Array} | undefined;
    const salt = user?.salt ?? randomBytes(16).toString("hex");
    const hash = await derive(password, salt, 64) as Buffer;
    if (mode === "login") {
      if (!user || !timingSafeEqual(hash, user.hash)) throw new ApiError(401, "Incorrect username or password.");
      this.owner = user.id;
    } else {
      this.owner = randomUUID();
      const result = this.db.prepare("insert or ignore into users(id,username,salt,hash,catalog) values(?,?,?,?,?)")
        .run(this.owner, username, salt, hash, randomUUID());
      if (!result.changes) throw new ApiError(409, "That username is taken. Try signing in or choose another.");
    }
    this.token = randomBytes(32).toString("hex");
    this.db.prepare("delete from sessions where expires<=?").run(Date.now());
    this.db.prepare("insert into sessions values(?,?,?)").run(digest(this.token),this.owner,Date.now()+2592000000);
    this.session = {access_token:this.token, refresh_token:""};
    return true;
  }

  async resume({access_token}: Tokens) {
    const user = this.db.prepare(`select id,username from users join sessions on users.id=sessions.owner
      where sessions.digest=? and expires>?`).get(digest(access_token),Date.now()) as {id:string; username:string} | undefined;
    if (!user) throw unauthorized();
    this.owner = user.id;
    this.token = access_token;
    return user;
  }
  async logout() {
    this.db.prepare("delete from sessions where digest=?").run(digest(this.token));
  }
  async inventory() {
    const catalog = this.db.prepare("select catalog from users where id=?").get(this.owner)!.catalog as string;
    const rows = this.db.prepare("select id,data,quantity,version from scents where owner=? order by rowid desc")
      .all(this.owner) as Row[];
    return {catalog, items:rows.map(unpack)};
  }

  async add(draft: Draft) {
    const {photo,quantity,...data} = draft;
    if (!!photo !== !!data.signature) throw new ApiError(400,"Choose the photo again.");
    const key = identity(draft);
    this.db.exec("begin immediate");
    try {
      const row = this.db.prepare("select id,data,quantity,version from scents where owner=? and identity=?")
        .get(this.owner,key) as Row | undefined;
      const id = row?.id ?? randomUUID();
      if (row) {
        if (row.quantity + quantity > 99999) throw new ApiError(400,"Quantity cannot exceed 99,999.");
        const saved = JSON.parse(row.data);
        saved.purchase = data.purchase ?? saved.purchase;
        saved.retail = data.retail ?? saved.retail;
        saved.signature ??= data.signature;
        this.db.prepare(`update scents set data=?, quantity=quantity+?, photo=coalesce(photo,?), version=version+1
          where id=? and owner=?`).run(JSON.stringify(saved), quantity, photo ?? null, id, this.owner);
      } else {
        this.db.prepare("insert into scents(id,owner,identity,data,quantity,photo) values(?,?,?,?,?,?)")
          .run(id,this.owner,key,JSON.stringify(data),quantity,photo ?? null);
      }
      this.db.exec("commit");
      return id;
    } catch (error) {
      this.db.exec("rollback");
      throw error;
    }
  }

  async change(id: string, version: number, draft?: Draft) {
    const where = " where id=? and owner=? and version=?";
    const args = [id, this.owner, version];
    if (!draft) {
      if (!this.db.prepare("delete from scents" + where).run(...args).changes) throw conflict();
      return;
    }
    const {photo, quantity, ...data} = draft;
    const row = this.db.prepare("select data from scents" + where).get(...args);
    if (!row) throw conflict();
    if (photo === undefined && JSON.parse(row.data as string).signature !== data.signature)
      throw new ApiError(400, "Choose the photo again.");
    const setPhoto = photo === undefined ? "" : ", photo=?";
    const result = this.db.prepare("update or ignore scents set data=?, identity=?, quantity=?, version=version+1" + setPhoto + where)
      .run(JSON.stringify(data),identity(draft),quantity,...(photo === undefined ? [] : [photo]),...args);
    if (!result.changes) throw conflict();
  }
  private catalogOwner(key: string) {
    const row = this.db.prepare("select id from users where catalog=?").get(key);
    if (!row) throw missing();
    return row.id as string;
  }
  async catalog(key: string) {
    const rows = this.db.prepare(`select id,data,quantity,version from scents
      where owner=? and json_extract(data,'$.listing') is not null order by rowid desc`)
      .all(this.catalogOwner(key)) as Row[];
    return rows.map(row => asListing(unpack(row)));
  }
  async photo(id: string, key?: string) {
    const owner = key ? this.catalogOwner(key) : this.owner;
    const condition = key ? " and json_extract(data,'$.listing') is not null" : "";
    const row = this.db.prepare("select photo from scents where id=? and owner=?" + condition).get(id,owner);
    if (!row?.photo) throw missing();
    return row.photo as string;
  }
}
