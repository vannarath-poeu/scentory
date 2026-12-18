import type { Scent } from "../shared/model.js";

export type Picture = { photo:string; signature:string };
export async function prepare(file:File): Promise<Picture> {
  const img = new Image();
  const url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode().catch(()=>{throw Error("This photo couldn’t be opened. Try a JPEG or PNG.");});
    const canvas = document.createElement("canvas");
    const scale = Math.min(1,1400/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth*scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight*scale));
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(img,0,0,canvas.width,canvas.height);
    for (const quality of [0.88,0.77,0.64,0.48,0.32]) {
      const photo = canvas.toDataURL("image/jpeg",quality).split(",")[1];
      if (photo && photo.length <= 700000) {
        const thumb = document.createElement("canvas");
        thumb.width = thumb.height = 12;
        const ctx = thumb.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(canvas,0,0,12,12);
        return {photo, signature:encode(ctx.getImageData(0,0,12,12).data)};
      }
    }
    throw Error("Choose a smaller photo.");
  } finally { URL.revokeObjectURL(url); }
}

// 12 x 12 RGB thumbnail. This stays in the owner's inventory and lets a new
// photograph be compared without downloading every original.
export function encode(pixels: Uint8ClampedArray) {
  if (pixels.length !== 12*12*4) throw Error("Invalid thumbnail.");
  let rgb = "";
  for (let i=0; i<pixels.length; i+=4) rgb += String.fromCharCode(pixels[i],pixels[i+1],pixels[i+2]);
  return btoa(rgb);
}

function similarity(a: string, b: string) {
  if (a === b) return 1;
  let error = 0, x = 0, y = 0, xx = 0, yy = 0, xy = 0;
  for (let i=0; i<a.length; i++) {
    const p = a.charCodeAt(i), q = b.charCodeAt(i);
    error += Math.abs(p-q);
    x += p; y += q; xx += p*p; yy += q*q; xy += p*q;
  }
  const n = a.length;
  const correlation = (xy-x*y/n)/Math.sqrt(Math.max(1,(xx-x*x/n)*(yy-y*y/n)));
  return 0.55*Math.max(0,correlation) + 0.45*Math.max(0,1-error/(n*110));
}

export function photoMatches(items:Scent[], signature:string) {
  const query = atob(signature);
  return items
    .filter(item=>item.signature)
    .map(item=>({item,score:similarity(query,atob(item.signature!))}))
    .filter(({score})=>score>=0.44)
    .sort((a,b)=>b.score-a.score)
    .slice(0,8)
    .map(({item})=>item);
}
