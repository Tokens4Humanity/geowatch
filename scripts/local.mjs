import http from "node:http";
import fs from "node:fs";
import worker from "../worker/index.js";
http
  .createServer(async (req, res) => {
    try {
      if (/^\/(index.html|app.js|style.css|icon.svg)?$/.test(req.url)) {
        res.setHeader(
          "content-type",
          req.url.endsWith("js")
            ? "application/javascript"
            : req.url.endsWith("css")
              ? "text/css"
              : req.url.endsWith("svg")
                ? "image/svg+xml"
                : "text/html",
        );
        return res.end(
          fs.readFileSync("src" + (req.url === "/" ? "/index.html" : req.url)),
        );
      }
      const response = await worker.fetch(
        new Request("http://127.0.0.1:5182" + req.url),
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      console.error(e.message);
      res.writeHead(500);
      res.end();
    }
  })
  .listen(5182, "127.0.0.1", () => console.log("Local http://127.0.0.1:5182/"));
