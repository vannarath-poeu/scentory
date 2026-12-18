import { mkdir, copyFile, cp, rm } from "node:fs/promises";

await rm("dist", {recursive:true, force:true});
await mkdir("dist/vendor", {recursive:true});
for (const path of ["web","shared"]) await cp("build/" + path,"dist/" + path,{recursive:true});
for (const path of ["index.html","styles.css"]) await copyFile("public/" + path,"dist/" + path);
for (const [source, name] of Object.entries({
  "react/umd/react.production.min.js":"react.js",
  "react-dom/umd/react-dom.production.min.js":"react-dom.js"
})) await copyFile("node_modules/" + source,"dist/vendor/" + name);
