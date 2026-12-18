import { app } from "./app.mjs";

export function httpHandler(port, db) {
  return async (req, res) => {
    try {
      if (!["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host) || !req.url.startsWith("/") || req.url.startsWith("//")) {
        res.writeHead(400).end();
        return;
      }
      const chunks = [];
      let length = 0;
      for await (const bytes of req) {
        if ((length += bytes.length) > 800000) {
          res.writeHead(413, {"Content-Type":"application/json"}).end(JSON.stringify({error:"Please choose a smaller photo."}));
          return;
        }
        chunks.push(bytes);
      }
      const request = new Request("http://" + req.headers.host + req.url, {
        headers:req.headers, method:req.method, body:length ? Buffer.concat(chunks) : undefined
      });
      const response = await app(request, db);
      res.statusCode = response.status;
      for (const [name, value] of response.headers) {
        if (name !== "set-cookie") res.setHeader(name,value);
      }
      if (response.headers.has("set-cookie")) res.setHeader("Set-Cookie",response.headers.getSetCookie());
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      console.error(error.message);
      res.writeHead(500).end();
    }
  };
}
