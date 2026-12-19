"use strict";
const http = require("node:http");
const crypto = require("node:crypto");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const PHONE_TOKEN = process.env.PHONE_TOKEN;
const PROXY_TOKEN = process.env.PROXY_TOKEN;
if (!PHONE_TOKEN || !PROXY_TOKEN) {
  console.error("Set PHONE_TOKEN and PROXY_TOKEN in the environment.");
  process.exit(1);
}
const MAX_REQUEST = 1 * 1024 * 1024;
const MAX_RESPONSE = 8 * 1024 * 1024;
const pending = new Map();
let phone = null;

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function bearer(req) {
  const value = req.headers.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(value);
  return match ? match[1] : "";
}
function send(message) {
  if (!phone || phone.readyState !== WebSocket.OPEN) return false;
  phone.send(JSON.stringify(message));
  return true;
}
function json(res, status, value) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
}
const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    return json(res, 200, { ok: true, phoneConnected: !!phone && phone.readyState === WebSocket.OPEN });
  }
  if (req.method !== "POST" || req.url !== "/fetch") return json(res, 404, { error: "Not found" });
  if (!safeEqual(bearer(req), PROXY_TOKEN)) return json(res, 401, { error: "Unauthorized" });
  if (!phone || phone.readyState !== WebSocket.OPEN) return json(res, 503, { error: "Phone agent offline" });

  let raw = "";
  req.setEncoding("utf8");
  req.on("data", chunk => {
    raw += chunk;
    if (Buffer.byteLength(raw) > MAX_REQUEST) {
      json(res, 413, { error: "Request too large" });
      req.destroy();
    }
  });
  req.on("end", () => {
    let input;
    try { input = JSON.parse(raw || "{}"); } catch { return json(res, 400, { error: "Invalid JSON" }); }
    if (typeof input.url !== "string" || !/^https?:\/\//i.test(input.url)) return json(res, 400, { error: "A valid http(s) URL is required" });
    const method = String(input.method || "GET").toUpperCase();
    if (!/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(method)) return json(res, 400, { error: "Unsupported method" });
    if (input.body !== undefined && (typeof input.body !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.body))) {
      return json(res, 400, { error: "body must be base64" });
    }
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      pending.delete(id);
      json(res, 504, { error: "Phone request timed out" });
    }, 65000);
    pending.set(id, { res, timer });
    if (!send({ type: "FETCH", id, url: input.url, method, headers: input.headers || {}, body: input.body || "" })) {
      clearTimeout(timer); pending.delete(id);
      return json(res, 503, { error: "Phone agent disconnected" });
    }
  });
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 12 * 1024 * 1024 });
server.on("upgrade", (req, socket, head) => {
  if (req.url !== "/agent" || !safeEqual(bearer(req), PHONE_TOKEN)) {
    socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    return;
  }
  wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws, req));
});
wss.on("connection", ws => {
  if (phone && phone.readyState === WebSocket.OPEN) phone.close(4001, "Replaced");
  phone = ws;
  console.log("Phone agent connected");
  ws.on("message", raw => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (msg.type !== "FETCH_RESULT" || typeof msg.id !== "string") return;
    const item = pending.get(msg.id);
    if (!item) return;
    pending.delete(msg.id);
    clearTimeout(item.timer);
    const body = Buffer.from(typeof msg.body === "string" ? msg.body : "", "base64");
    if (body.length > MAX_RESPONSE) return json(item.res, 502, { error: "Upstream response too large" });
    const headers = { "cache-control": "no-store" };
    if (msg.headers && typeof msg.headers["content-type"] === "string") headers["content-type"] = msg.headers["content-type"];
    headers["content-length"] = body.length;
    item.res.writeHead(Number(msg.status) || 502, headers);
    item.res.end(body);
  });
  ws.on("close", () => {
    if (phone === ws) phone = null;
    for (const [id, item] of pending) {
      clearTimeout(item.timer);
      json(item.res, 503, { error: "Phone agent disconnected" });
      pending.delete(id);
    }
    console.log("Phone agent disconnected");
  });
  ws.on("error", err => console.error("WebSocket error:", err.message));
});
server.listen(PORT, "0.0.0.0", () => console.log("Phone IP Gateway listening on " + PORT));
