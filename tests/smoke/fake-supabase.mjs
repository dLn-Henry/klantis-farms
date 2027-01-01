// A stand-in Supabase for smoke tests: signed out, empty tables, no-op functions.
import { createServer } from "node:http";
createServer((req, res) => {
  if (req.url.includes("submit_contact") || req.url.includes("record_error")) console.log("RPC", req.url);
  const send = (code, body) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*" }); res.end(JSON.stringify(body)); };
  if (req.method === "OPTIONS") return send(200, {});
  if (req.url.startsWith("/auth/")) return send(401, { message: "no session" });
  if (req.url.startsWith("/rest/v1/rpc/")) return send(200, /get_public_(products|categories|variants|deals|product_batches)|get_rating|get_product_reviews/.test(req.url) ? [] : null);
  if (req.url.startsWith("/rest/")) return (req.headers.accept ?? "").includes("pgrst.object") ? send(406, { code: "PGRST116", message: "no rows" }) : send(200, []);
  send(404, {});
}).listen(Number(process.env.PORT ?? 54321));
