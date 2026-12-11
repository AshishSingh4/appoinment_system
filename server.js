// HTTP server: REST API + static files, using only Node.js built-ins.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { PublicPath } from "./src/config.js";
import * as appointments from "./src/appointments.js";
import { subscribe, broadcast } from "./src/events.js";

const PORT = process.env.PORT || 3000;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const sendJson = (res, status, body) => {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e5) reject(new appointments.AppError("Body too large", 413));
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new appointments.AppError("Invalid JSON body"));
      }
    });
  });

const serveStatic = (req, res, pathname) => {
  const pages = { "/": "/doctor.html", "/doctor": "/doctor.html", "/display": "/display.html" };
  const file = path.join(PublicPath, pages[pathname] || pathname);
  // Block path traversal such as /../server.js
  if (!file.startsWith(PublicPath) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    return res.end("Not found");
  }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
};

// Route table for /api/appointments...
const api = async (req, res, pathname) => {
  const parts = pathname.split("/").filter(Boolean); // ["api","appointments",":pk","call"]
  const method = req.method;

  if (pathname === "/api/events" && method === "GET") return subscribe(req, res);
  if (pathname === "/api/current" && method === "GET") {
    return sendJson(res, 200, { current: appointments.current() });
  }
  if (pathname === "/api/state" && method === "GET") {
    return sendJson(res, 200, appointments.state());
  }
  if (parts[1] !== "appointments") throw new appointments.AppError("Unknown endpoint", 404);

  if (parts.length === 2 && method === "GET") return sendJson(res, 200, appointments.list());

  if (parts.length === 2 && method === "POST") {
    const created = appointments.register(await readBody(req));
    broadcast("registered", { appointment: created });
    return sendJson(res, 201, created);
  }

  if (parts[2] === "next" && parts[3] === "call" && method === "POST") {
    const updated = appointments.callNext();
    broadcast("called", { appointment: updated });
    return sendJson(res, 200, updated);
  }

  const pk = Number(parts[2]);
  if (!Number.isInteger(pk)) throw new appointments.AppError("Invalid appointment id");

  if (parts[3] === "call" && method === "POST") {
    const updated = appointments.call(pk);
    broadcast("called", { appointment: updated, current: appointments.current() });
    return sendJson(res, 200, updated);
  }
  if (parts[3] === "status" && method === "POST") {
    const { status } = await readBody(req);
    const updated = appointments.setStatus(pk, status);
    // A status change to "Called" is a new call; anything else is just a status update.
    broadcast(status === "Called" ? "called" : "status", {
      appointment: updated,
      current: appointments.current(),
    });
    return sendJson(res, 200, updated);
  }
  if (parts.length === 3 && method === "DELETE") {
    const removed = appointments.remove(pk);
    broadcast("status", { appointment: removed, current: appointments.current() });
    return sendJson(res, 200, removed);
  }
  throw new appointments.AppError("Unknown endpoint", 404);
};

http
  .createServer(async (req, res) => {
    const { pathname } = new URL(req.url, `http://${req.headers.host}`);
    try {
      if (pathname === "/favicon.ico") {
        res.writeHead(204); // no icon; avoids a 404 in the browser console
        return res.end();
      }
      if (pathname.startsWith("/api/")) return await api(req, res, pathname);
      serveStatic(req, res, pathname);
    } catch (err) {
      if (!(err instanceof appointments.AppError)) console.error(err);
      sendJson(res, err.status || 500, { error: err.status ? err.message : "Server error" });
    }
  })
  .listen(PORT, () => {
    console.log(`Doctor interface : http://localhost:${PORT}/doctor`);
    console.log(`Display interface: http://localhost:${PORT}/display`);
  });
