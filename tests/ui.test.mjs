import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Collection } from "../dist/web/collection.js";
import { Auth } from "../dist/web/auth.js";
import { Editor } from "../dist/web/editor.js";
import { asListing } from "../dist/shared/model.js";

globalThis.React = React;
const example = {
  id:"example",version:1,name:"Chance",brand:"Chanel",size:50,concentration:"Eau de Toilette",description:"Fresh",
  notes:"Secret note",purchase:{amount:"50",currency:"USD"},retail:{amount:"100",currency:"USD"},
  listing:{amount:"145",currency:"EUR"},signature:"X".repeat(576),quantity:3
};
const config = {local:true};
const render = (component,props)=>renderToStaticMarkup(React.createElement(component,props));

test("built sign-in and collection screens expose core actions",()=>{
  const signIn = render(Auth,{local:true});
  for (const value of ["Sign in","Create account","Username","Password"]) assert.ok(signIn.includes(value));
  assert.doesNotMatch(signIn,/email|example.com/i);
  assert.match(signIn,/autoComplete="username"/i);
  const inventory = {username:"test",catalog:"example",items:[]};
  const empty = render(Collection,{inventory,config});
  assert.match(empty,/Add your first perfume/);
  const collection = render(Collection,{inventory:{...inventory,items:[example]},config});
  for (const value of ["1 perfume","3 bottles","1 listed","Share catalog","Find by photo","Add perfume","Chanel","Chance","USD 50"]) {
    assert.ok(collection.includes(value),value);
  }
});

test("public view renders only catalog fields and cannot edit or add",()=>{
  const raw = render(Collection,{catalog:"public",listings:[asListing(example)]});
  assert.match(raw,/EUR 145/);
  assert.match(raw,/key=public/);
  assert.doesNotMatch(raw,/Secret note|USD|3 bottles|Share catalog|Find by photo|Add perfume|Account/);
});

test("editor handles existing prices and a blank private draft",()=>{
  const empty = render(Editor,{items:[]});
  assert.match(empty,/Take or choose photo/);
  assert.doesNotMatch(empty,/Catalog price/);
  const edit = render(Editor,{items:[example],item:example});
  const choices = [...edit.matchAll(/<select[^>]*currency"[^>]*>(.*?)<\/select>/g)];
  assert.equal(choices.length,3);
  for (const [,options] of choices)
    assert.deepEqual([...options.matchAll(/<option[^>]*>(.*?)<\/option>/g)].map(m=>m[1]),["USD","EUR"]);
  for (const field of ["Purchase price","Suggested retail price","Catalog price","Secret note","Save changes"])
    assert.ok(edit.includes(field));
});
