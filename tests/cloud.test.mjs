import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import handler from "../build/api/scentory.js";

test("serverless entry point uses Supabase user tokens, separate catalog RPC and secure cookies",async t=>{
  process.env.SUPABASE_URL = "https://db.example.com";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable-test";
  process.env.VERCEL = "1";
  const catalog=randomUUID();
  const data={name:"Example",brand:"Brand"};
  const id=randomUUID();
  const username="ម្ដាយ";
  const user={id:randomUUID(),user_metadata:{username}};
  let requests=0;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    const path = new URL(url).pathname;
    assert.equal(options.headers.apikey,"publishable-test");
    if (path==="/auth/v1/signup" || path==="/auth/v1/token") {
      const body=JSON.parse(options.body);
      if (path==="/auth/v1/signup") {
        assert.match(body.email,/^[a-f0-9]{64}@accounts[.]scentory[.]invalid$/);
        assert.deepEqual(body.data,{username});
        user.email=body.email;
      } else if (body.refresh_token) {
        assert.equal(body.refresh_token,"refresh");
      } else {
        assert.equal(body.email,user.email);
        assert.equal(body.password,"password123");
      }
      requests++;
      return Response.json({access_token:"access",refresh_token:"refresh",user});
    }
    if (path==="/rest/v1/rpc/read_catalog") {
      assert.equal(options.headers.Authorization,undefined);
      assert.deepEqual(JSON.parse(options.body),{p_key:catalog});
      return Response.json([]);
    }
    assert.equal(options.headers.Authorization,"Bearer access");
    if (path==="/auth/v1/user") return Response.json(user);
    if (path==="/rest/v1/rpc/my_catalog") return Response.json(catalog);
    if (path==="/rest/v1/scents") return Response.json([{id,data,quantity:1,version:1}]);
    throw Error("Unexpected request");
  });
  const request = (action,options)=>handler.fetch(new Request("https://example.com/api/scentory?action="+action,options));
  const body={method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username,password:"password123"})};
  assert.equal((await request("register",body)).status,200);
  const login = await request("login",body);
  const cookies = login.headers.getSetCookie();
  assert.equal(cookies.length,2);
  assert.ok(cookies.every(c=>c.includes("Secure") && c.includes("HttpOnly")));
  const cookie = cookies.map(c=>c.split(";")[0]).join("; ");
  const inventory = await request("inventory",{headers:{cookie}});
  assert.deepEqual(await inventory.json(),{username,catalog,items:[{...data,id,quantity:1,version:1}]});
  const renewed=await request("inventory",{headers:{cookie:"sc_refresh=refresh"}});
  assert.equal((await renewed.json()).username,username);
  assert.equal(requests,3);
  assert.deepEqual(await (await request("catalog&key="+catalog)).json(),[]);
});
