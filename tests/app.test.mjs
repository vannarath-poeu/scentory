import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app } from "../scripts/app.mjs";
import { openLocal } from "../build/server/sqlite.js";
import { matches, identity } from "../build/shared/model.js";

const username = "mom";
const credentials = {username,password:"correct-local-password"};
const photo = readFileSync("public/samples/1.jpg").toString("base64");
const scent = {
  name:"Bal d’Afrique",brand:"Byredo",description:"Citrus and vetiver",concentration:"Eau de Parfum",size:100,
  quantity:2,purchase:{amount:"78.50",currency:"USD"},retail:{amount:"120",currency:"EUR"},
  listing:{amount:"95",currency:"USD"},notes:"Shelf 7, កម្ពុជា",photo,signature:"A".repeat(576)
};

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(),"scentory-"));
  const path = join(dir,"test.db");
  let db = openLocal(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  function client() {
    let cookie = "";
    async function request(action,body,params={},headers={}) {
      const url = "http://localhost:3000/api/scentory?" + new URLSearchParams({action,...params});
      const res = await app(new Request(url,{
        method:body===undefined?"GET":"POST",
        headers:{cookie,"Content-Type":"application/json",...headers},
        body:body===undefined?undefined:JSON.stringify(body)
      }),db);
      const updates = res.headers.getSetCookie();
      if (updates.length) {
        assert.ok(updates.every(value=>value.includes("HttpOnly") && value.includes("SameSite=Lax")));
        cookie = updates.map(pair=>pair.split(";")[0]).join("; ");
      }
      assert.equal(res.headers.get("Cache-Control"),"private, no-store");
      return res;
    }
    async function send(action,body,status=200,params={}) {
      const response = await request(action,body,params);
      const result = await response.json();
      assert.equal(response.status,status,JSON.stringify(result).slice(0,250));
      return result;
    }
    return {request,send,getCookie:()=>cookie};
  }
  return {client,restart(beforeOpen){beforeOpen?.(db);db.close();db=openLocal(path);}};
}

test("registration, persistent restart, cookie revocation and login", async t=>{
  const {client,restart} = setup(t);
  const owner = client();
  await owner.send("inventory",undefined,401);
  await owner.send("register",{username,password:"weak"},400);
  assert.equal((await owner.send("register",credentials)).signedIn,true);
  await owner.send("add",scent);
  await client().send("register",{...credentials,username:username.toUpperCase()},409);
  const cookie = owner.getCookie();
  restart();
  const data = await owner.send("inventory");
  assert.equal(data.username,username);
  assert.ok(!("email" in data));
  assert.equal(data.items.length,1);
  assert.equal(data.items[0].purchase.amount,"78.50");
  assert.equal(data.items[0].photo,undefined);
  await owner.send("logout",{});
  await owner.send("inventory",undefined,401);
  assert.equal((await client().request("inventory",undefined,{},{cookie})).status,401);
  await owner.send("login",{...credentials,password:"wrong-password"},401);
  await owner.send("login",{...credentials,username:"  MoM  "});
  assert.equal((await owner.send("inventory")).catalog,data.catalog);
});

test("duplicates combine atomically and preserve existing notes, listing and photo",async t=>{
  const {client} = setup(t);
  const {send,request} = client();
  await send("register",credentials);
  const {id} = await send("add",scent);
  const duplicate = {...scent,brand:"  BYREDO ",name:"BAL D'AFRIQUE",quantity:1,photo:null,signature:null,
    listing:null, notes:"overwrite", purchase:{currency:"EUR",amount:"84.50"},retail:null};
  const results = await Promise.all(Array.from({length:6},()=>send("add",duplicate)));
  assert.ok(results.every(result=>result.id===id));
  const {items:[item]} = await send("inventory");
  assert.equal(item.quantity,8);
  assert.equal(item.version,7);
  assert.equal(item.notes,scent.notes);
  assert.deepEqual(item.listing,scent.listing);
  assert.deepEqual(item.purchase,duplicate.purchase);
  assert.deepEqual(item.retail,scent.retail);
  assert.equal(item.signature,scent.signature);
  assert.deepEqual(Buffer.from(await (await request("photo",undefined,{id})).arrayBuffer()),Buffer.from(photo,"base64"));
  await send("add",{...scent,quantity:99999},400);
  await send("add",{...scent,size:50});
  await send("add",{...scent,concentration:"Parfum"});
  assert.equal((await send("inventory")).items.length,3);
  await send("edit",{...item,size:50},409);
  await send("edit",{...item,quantity:1});
  await send("edit",item,409);
  await send("delete",item,409);
  await send("delete",{id,version:8});
  await send("photo",undefined,404,{id});
});

test("account boundaries include photos, mutations and catalog access",async t=>{
  const {client} = setup(t);
  const a = client(), b = client(), visitor = client();
  await a.send("register",credentials);
  await b.send("register",{...credentials,username:"other"});
  const {id} = await a.send("add",scent);
  const {id:privateId} = await a.send("add",{...scent,name:"Private",listing:null});
  const {catalog:key,items} = await a.send("inventory");
  const listed = items.find(i=>i.id===id);
  const other = await b.send("inventory");
  assert.notEqual(other.catalog,key);
  assert.equal(other.items.length,0);
  await b.send("photo",undefined,404,{id});
  await b.send("edit",listed,409);
  await b.send("delete",listed,409);
  await visitor.send("photo",undefined,401,{id});
  await visitor.send("catalog",undefined,404,{key:randomUUID()});
  const catalog = await visitor.send("catalog",undefined,200,{key});
  assert.deepEqual(catalog,[{id,brand:scent.brand,name:scent.name,description:scent.description,
    size:scent.size,concentration:scent.concentration,listing:scent.listing,hasPhoto:true}]);
  await visitor.send("photo",undefined,404,{id:privateId,key});
  await visitor.send("photo",undefined,404,{id,key:other.catalog});
  const image = await visitor.request("photo",undefined,{id,key});
  assert.equal(image.headers.get("Content-Type"),"image/jpeg");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),Buffer.from(photo,"base64"));
  await a.send("edit",{...listed,listing:null});
  await visitor.send("photo",undefined,404,{id,key});
  assert.deepEqual(await visitor.send("catalog",undefined,200,{key}),[]);
  assert.equal((await a.request("photo",undefined,{id})).status,200);
  await a.send("edit",{...listed,photo:null,signature:null,version:2});
  await a.send("photo",undefined,404,{id});
});

test("invalid input, foreign origins and unsupported actions fail closed",async t=>{
  const {client} = setup(t);
  const {send,request} = client();
  assert.equal((await request("register",credentials,{},{"sec-fetch-site":"cross-site"})).status,403);
  assert.equal((await app(new Request("http://localhost:3000/api/scentory?action=register",{method:"POST",headers:{origin:"https://example.com"}}))).status,403);
  await send("register",credentials);
  for (const patch of [{name:"   "},{quantity:0},{quantity:1.5},{photo:"no"},{signature:null},{photo:undefined},
    {purchase:{amount:"3.40",currency:"JPY"}},{retail:{amount:"-12",currency:"USD"}},{listing:{amount:"2",currency:"FAKE"}}])
    await send("add",{...scent,...patch},400);
  for (const field of ["purchase","retail","listing"]) {
    for (const currency of ["SGD","KHR","GBP","usd"])
      await send("add",{...scent,[field]:{currency,amount:"1"}},400);
    await send("add",{...scent,[field]:{currency:"EUR",amount:"0.001"}},400);
  }
  await send("add",{...scent,photo:"0".repeat(780000)},413);
  await send("catalog",undefined,400,{key:"invalid"});
  await send("unexpected",{},404);
  assert.deepEqual(await send("config"),{local:true});
  assert.equal((await send("inventory")).items.length,0);
});

test("text search includes all owner fields, Unicode and prices",()=>{
  for (const term of ["afrique byredo","Bal d'Afrique","vetiver","parfum 100 ml","100ml","USD 78.50","កម្ពុជា","shelf 7","USD 78.5","EUR 120","USD 95"])
    assert.equal(matches(scent,term),true,term);
  assert.equal(matches(scent,"dior"),false);
  assert.equal(identity({...scent,brand:"Café"}),identity({...scent,brand:"CAFE"}));
});

test("static build serves the app and excludes server code, secrets and local data",async()=>{
  for (const path of ["/","/styles.css","/vendor/react.js","/vendor/react-dom.js","/web/main.js","/web/collection.js","/shared/model.js"]) {
    const res = await app(new Request("http://localhost:3000"+path));
    assert.equal(res.status,200,path);
    assert.ok((await res.arrayBuffer()).byteLength>100,path);
  }
  for (const path of ["/.env.local","/.data/scentory.sqlite","/server/supabase.js","/api/scentory.js","/scripts/local.mjs","/samples/1.jpg"])
    assert.equal((await app(new Request("http://localhost:3000"+path))).status,404);
});

test("HTTP adapter serves the compiled UI, sets cookies, and accepts an authenticated write",async t=>{
  // Exercise Node's HTTP parsing and response serialization entirely in memory.
  const { createServer } = await import("node:http");
  const { Duplex } = await import("node:stream");
  const { httpHandler } = await import("../scripts/http.mjs");
  const db = openLocal(":memory:");
  const server = createServer(httpHandler(3000,db));
  t.after(()=>{server.close();db.close();});
  const request = async (path,body,cookie="")=>new Promise((resolve,reject)=>{
    let output = "";
    const stream = new Duplex({
      read(){},
      write(chunk,encoding,callback){output+=chunk.toString();callback();},
      final(callback){callback();resolve(output);}
    });
    stream.on("error",reject);
    server.emit("connection",stream);
    const data = body ? JSON.stringify(body) : "";
    const head = [(body ? "POST" : "GET")+" "+path+" HTTP/1.1","Host: localhost:3000","Connection: close",
      "Origin: http://localhost:3000","Cookie: "+cookie,"Content-Type: application/json","Content-Length: "+Buffer.byteLength(data)];
    stream.push(head.join("\r\n")+"\r\n\r\n"+data);
  });
  const root = await request("/");
  assert.match(root,/200 OK/);
  assert.match(root,/web\/main.js/);
  const registered = await request("/api/scentory?action=register",credentials);
  const cookie = registered.match(/Set-Cookie: (sc_access=[^;]+)/i)?.[1];
  assert.ok(cookie);
  assert.match(await request("/api/scentory?action=add",scent,cookie),/200 OK/);
  assert.match(await request("/api/scentory?action=inventory",null,cookie),/Byredo/);
});

test("usernames allow Khmer, normalize case and reject email addresses",async t=>{
  const {client}=setup(t);
  const owner=client();
  for (const value of ["", "  ", "mom@example.com", "two words", "_mom", "x".repeat(33)])
    await owner.send("register",{...credentials,username:value},400);
  await owner.send("login",{email:"mom@example.com",password:credentials.password},400);
  const khmer={...credentials,username:"ម្ដាយ"};
  await owner.send("register",khmer);
  assert.equal((await owner.send("inventory")).username,khmer.username);
  await owner.send("logout",{});
  await owner.send("login",khmer);
  await client().send("register",{...credentials,username:"MOM.1-x_y"});
  await client().send("register",{...credentials,username:" mom.1-X_Y "},409);
});

test("email migration preserves accounts, active sessions, passwords, inventory and catalog links",async t=>{
  const {client,restart}=setup(t);
  const a=client(),b=client();
  await a.send("register",credentials);
  await b.send("register",{username:"second",password:"second-password"});
  await a.send("add",scent);
  const original=await a.send("inventory");
  restart(db=>{
    db.exec(`alter table users rename column username to email;
      update users set email=case when email='mom' then 'mom@one.test' else 'mom@two.test' end;`);
  });
  assert.deepEqual(await a.send("inventory"),original);
  assert.equal((await b.send("inventory")).username,"mom_2");
  await a.send("logout",{});
  await b.send("logout",{});
  restart();
  await a.send("login",credentials);
  await b.send("login",{username:"mom_2",password:"second-password"});
  assert.deepEqual(await a.send("inventory"),original);
  assert.deepEqual((await b.send("inventory")).items,[]);
});
