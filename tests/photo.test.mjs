import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { encode, photoMatches } from "../dist/web/photo.js";
import { draft } from "../build/server/validation.js";

test("ranks six existing bottle photos against their slightly cropped counterparts",async()=>{
  const originals=[], crops=[];
  for (let n=1;n<=6;n++) {
    const image = await loadImage("public/samples/"+n+".jpg");
    const signature = offset=>{
      const context = createCanvas(12,12).getContext("2d");
      context.imageSmoothingQuality = "high";
      context.drawImage(image,offset,offset,image.width-offset*2,image.height-offset*2,0,0,12,12);
      return encode(context.getImageData(0,0,12,12).data);
    };
    originals.push({name:"Perfume "+n,brand:"Brand",signature:signature(0)});
    crops.push(signature(20));
  }
  for (const [index,signature] of crops.entries()) {
    assert.ok(draft.shape.signature.safeParse(signature).success);
    assert.equal(photoMatches(originals,signature)[0],originals[index]);
  }
});

test("photo search ignores entries without pictures, regardless of name or brand",()=>{
  const item = {brand:"Byredo",name:"Bal d’Afrique",signature:null};
  const signature = "A".repeat(576);
  assert.deepEqual(photoMatches([item],signature),[]);
  const image = {...item,signature};
  assert.deepEqual(photoMatches([item,image],signature),[image]);
});
