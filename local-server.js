const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");
const { DatabaseSync } = require("node:sqlite");

const os = require("node:os");
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT_DIR, "data");
const DB_PATH = path.join(DATA_DIR, "freight-desk.db");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

/* ============================================================================
   SQLITE DATABASE INITIALIZATION (ZERO SYNTHETIC DATA)
   ============================================================================ */
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS admin_users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    displayName TEXT NOT NULL DEFAULT 'Owner',
    passwordHash TEXT NOT NULL,
    createdAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    role TEXT NOT NULL,
    subjectId TEXT NOT NULL,
    displayName TEXT NOT NULL,
    createdAt INTEGER NOT NULL,
    expiresAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS company_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL DEFAULT 'Saraswathi Enterprises',
    tagline TEXT NOT NULL DEFAULT '',
    founder TEXT NOT NULL DEFAULT '',
    founderRole TEXT NOT NULL DEFAULT 'Founder',
    founderMessage TEXT NOT NULL DEFAULT '',
    founded INTEGER,
    fleet INTEGER,
    city TEXT NOT NULL DEFAULT '',
    coverage_json TEXT NOT NULL DEFAULT '[]',
    services_json TEXT NOT NULL DEFAULT '[]',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    updatedAt INTEGER NOT NULL DEFAULT 0
  );

  INSERT OR IGNORE INTO company_profile (id, name, founderRole, updatedAt)
  VALUES (1, 'Saraswathi Enterprises', 'Founder', 0);

  CREATE TABLE IF NOT EXISTS trucks (
    id TEXT PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    model TEXT NOT NULL DEFAULT '',
    condition TEXT NOT NULL DEFAULT 'good',
    notes TEXT NOT NULL DEFAULT '',
    lastService TEXT NOT NULL DEFAULT '',
    nextService TEXT NOT NULL DEFAULT '',
    insurance TEXT NOT NULL DEFAULT '',
    updatedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'Driver',
    phone TEXT NOT NULL DEFAULT '',
    truck TEXT NOT NULL DEFAULT '',
    tripRate REAL NOT NULL DEFAULT 0,
    joined TEXT NOT NULL DEFAULT '',
    userId TEXT,
    updatedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS trips (
    id TEXT PRIMARY KEY,
    ref TEXT NOT NULL UNIQUE,
    customer TEXT NOT NULL,
    customerKey TEXT NOT NULL,
    fromLoc TEXT NOT NULL,
    toLoc TEXT NOT NULL,
    truck TEXT NOT NULL DEFAULT '',
    driverId TEXT NOT NULL DEFAULT '',
    driverName TEXT NOT NULL DEFAULT '',
    helperId TEXT NOT NULL DEFAULT '',
    cargo TEXT NOT NULL DEFAULT '',
    weightT REAL DEFAULT 0,
    freight REAL DEFAULT 0,
    date TEXT NOT NULL,
    eta TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'scheduled',
    updatedAt INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS salaries (
    id TEXT PRIMARY KEY,
    workerId TEXT NOT NULL,
    month TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    paidOn TEXT NOT NULL DEFAULT '',
    updatedAt INTEGER NOT NULL
  );
`);

/* Clean up any legacy worker sessions */
db.prepare("DELETE FROM sessions WHERE role != 'admin'").run();

/* ============================================================================
   PASSWORD HASHING & SESSION MANAGEMENT
   ============================================================================ */
const COOKIE_NAME = "se_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || "").split(":");
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const target = Buffer.from(hex, "hex");
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function getSession(req, parsedUrl) {
  const headerToken = req.headers["x-session-token"];
  const queryToken = parsedUrl ? parsedUrl.searchParams.get("token") : null;
  const cookies = parseCookies(req);
  const token = (typeof headerToken === "string" && headerToken.trim()) || (queryToken && queryToken.trim()) || cookies[COOKIE_NAME];
  if (!token) return null;
  const row = db.prepare("SELECT * FROM sessions WHERE token = ? AND role = 'admin'").get(token);
  if (!row) return null;
  if (row.expiresAt < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return row;
}

function createSession(subjectId, displayName) {
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  db.prepare("INSERT INTO sessions (token, role, subjectId, displayName, createdAt, expiresAt) VALUES (?, 'admin', ?, ?, ?, ?)")
    .run(token, subjectId, displayName, now, expiresAt);
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  return {
    token,
    cookie: `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`
  };
}

function clearSessionCookie(req) {
  const headerToken = req.headers["x-session-token"];
  const cookies = parseCookies(req);
  const token = (typeof headerToken === "string" && headerToken.trim()) || cookies[COOKIE_NAME];
  if (token) db.prepare("DELETE FROM sessions WHERE token = ?").run(token);
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

function adminCount() {
  return db.prepare("SELECT COUNT(*) AS c FROM admin_users").get().c;
}

/* ============================================================================
   HELPERS & REAL-TIME SSE BROADCAST
   ============================================================================ */
const sseClients = new Set();
function broadcast(scope) {
  const payload = `data: ${JSON.stringify({ type: "sync", scope, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try { res.write(payload); } catch { sseClients.delete(res); }
  }
}

function pad(n) { return String(n).padStart(2, "0"); }
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function thisMonth() { return todayISO().slice(0, 7); }
function prevMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function truckKey(n) { return String(n || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
function formatINR(n) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);
}

const VALID_STATUSES = new Set(["scheduled", "in_transit", "delivered", "delayed"]);
const VALID_CONDITIONS = new Set(["good", "repair", "workshop", "off"]);

function mapTripRow(r) {
  return {
    id: r.id,
    ref: r.ref,
    customer: r.customer,
    customerKey: r.customerKey,
    from: r.fromLoc,
    to: r.toLoc,
    truck: r.truck,
    driverId: r.driverId,
    driverName: r.driverName,
    helperId: r.helperId,
    cargo: r.cargo,
    weightT: Number(r.weightT) || 0,
    freight: Number(r.freight) || 0,
    date: r.date,
    eta: r.eta,
    status: r.status,
    updatedAt: r.updatedAt
  };
}

function getCompany() {
  const r = db.prepare("SELECT * FROM company_profile WHERE id = 1").get();
  if (!r) return { name: "Saraswathi Enterprises", founderRole: "Founder", coverage: [], services: [] };
  let coverage = [], services = [];
  try { coverage = JSON.parse(r.coverage_json || "[]"); } catch {}
  try { services = JSON.parse(r.services_json || "[]"); } catch {}
  return {
    name: r.name || "Saraswathi Enterprises",
    tagline: r.tagline || "",
    founder: r.founder || "",
    founderRole: r.founderRole || "Founder",
    founderMessage: r.founderMessage || "",
    founded: r.founded || "",
    fleet: r.fleet || "",
    city: r.city || "",
    coverage,
    services,
    phone: r.phone || "",
    email: r.email || "",
    address: r.address || "",
    updatedAt: r.updatedAt || 0
  };
}

function getAllState() {
  const trips = db.prepare("SELECT * FROM trips ORDER BY date DESC, updatedAt DESC").all().map(mapTripRow);
  const trucks = db.prepare("SELECT * FROM trucks ORDER BY number ASC").all();
  const workers = db.prepare("SELECT * FROM workers ORDER BY name ASC").all();
  const salaries = db.prepare("SELECT * FROM salaries").all();
  const company = getCompany();
  return { company, trips, trucks, workers, salaries };
}

function nextTripRef() {
  const rows = db.prepare("SELECT ref FROM trips").all();
  let max = 1000;
  for (const r of rows) {
    const m = /(\d+)$/.exec(r.ref || "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return "TRP-" + (max + 1);
}

function calcWorkerPay(worker, month, trips, salaryMap) {
  const delivered = trips.filter(t =>
    t.status === "delivered" &&
    (t.date || "").slice(0, 7) === month &&
    (t.driverId === worker.id || t.helperId === worker.id)
  );
  const n = delivered.length;
  const rate = Number(worker.tripRate) || 0;
  const live = n * rate;
  const rec = salaryMap[worker.id + "_" + month];
  const paid = !!(rec && rec.status === "paid");
  const total = paid && rec.amount != null ? Number(rec.amount) : live;
  return { n, rate, live, total, paid, paidOn: paid ? (rec.paidOn || "") : "" };
}

function buildWorkerStatement(worker) {
  const allTrips = db.prepare("SELECT * FROM trips WHERE driverId = ? OR helperId = ? ORDER BY date DESC, ref DESC").all(worker.id, worker.id).map(mapTripRow);
  const salaries = db.prepare("SELECT * FROM salaries WHERE workerId = ?").all(worker.id);
  const salaryMap = Object.fromEntries(salaries.map(s => [s.id, s]));

  const monthSet = new Set();
  const cm = thisMonth();
  const pm = prevMonth();
  if ((worker.joined || "0000").slice(0, 7) <= cm) monthSet.add(cm);
  if ((worker.joined || "0000").slice(0, 7) <= pm) monthSet.add(pm);
  for (const t of allTrips) {
    const m = (t.date || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(m)) monthSet.add(m);
  }
  for (const s of salaries) {
    if (/^\d{4}-\d{2}$/.test(s.month)) monthSet.add(s.month);
  }

  const months = Array.from(monthSet).sort((a, b) => b.localeCompare(a)).slice(0, 6).map(m => {
    const pay = calcWorkerPay(worker, m, allTrips, salaryMap);
    return { month: m, n: pay.n, rate: pay.rate, total: pay.total, paid: pay.paid, paidOn: pay.paidOn };
  });

  return {
    name: worker.name,
    role: worker.role,
    truck: worker.truck || "",
    terms: `${formatINR(worker.tripRate)} per trip`,
    months,
    trips: allTrips.slice(0, 15).map(t => ({
      ref: t.ref,
      customer: t.customer,
      from: t.from,
      to: t.to,
      date: t.date,
      truck: t.truck,
      driver: t.driverName,
      status: t.status
    })),
    totalTripsCount: allTrips.length,
    updatedAt: Date.now()
  };
}

/* ============================================================================
   HTTP HELPERS & ROUTING
   ============================================================================ */
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Session-Token");
}

function sendJSON(res, status, data, extraHeaders) {
  const body = JSON.stringify(data);
  res.writeHead(status, Object.assign({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  }, extraHeaders || {}));
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) { reject(new Error("Payload too large")); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) { resolve({}); return; }
      try { resolve(JSON.parse(raw)); }
      catch { reject(new Error("Invalid JSON")); }
    });
    req.on("error", reject);
  });
}

function serveStatic(reqPath, res) {
  const cleanPath = reqPath.split("?")[0];
  let rel = cleanPath === "/" ? "index.html" : cleanPath.replace(/^\/+/, "");
  const ext = path.extname(rel).toLowerCase();
  if (!ext && ["admin", "track", "trips", "trucks", "workers", "salaries", "company"].includes(rel.split("/")[0])) {
    rel = "index.html";
  }
  const safePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!safePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403); res.end("Forbidden"); return;
  }
  fs.readFile(safePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
      return;
    }
    const finalExt = path.extname(safePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[finalExt] || "application/octet-stream" });
    res.end(content);
  });
}

function requireAdmin(req, res, parsedUrl) {
  const sess = getSession(req, parsedUrl);
  if (!sess) {
    sendJSON(res, 401, { error: "Admin login required." });
    return null;
  }
  return sess;
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsed = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const p = parsed.pathname;
  const method = req.method;

  try {
    /* ---------------- AUTHENTICATION ---------------- */
    if (method === "GET" && p === "/api/auth/session") {
      const sess = getSession(req, parsed);
      return sendJSON(res, 200, {
        authenticated: !!sess,
        displayName: sess ? sess.displayName : null,
        needsAdminSetup: adminCount() === 0,
        company: getCompany()
      });
    }

    if (method === "POST" && p === "/api/auth/admin-setup") {
      if (adminCount() > 0) return sendJSON(res, 403, { error: "Admin account already exists. Please sign in." });
      const b = await readBody(req);
      const username = String(b.username || "").trim().toLowerCase();
      const displayName = String(b.displayName || "").trim() || username;
      const password = String(b.password || "");
      if (username.length < 3) return sendJSON(res, 400, { error: "Username must be at least 3 characters." });
      if (password.length < 6) return sendJSON(res, 400, { error: "Password must be at least 6 characters." });

      const id = "adm_" + crypto.randomBytes(6).toString("hex");
      db.prepare("INSERT INTO admin_users (id, username, displayName, passwordHash, createdAt) VALUES (?, ?, ?, ?, ?)")
        .run(id, username, displayName, hashPassword(password), Date.now());
      const sess = createSession(id, displayName);
      return sendJSON(res, 201, { ok: true, displayName, token: sess.token }, { "Set-Cookie": sess.cookie });
    }

    if (method === "POST" && p === "/api/auth/admin-login") {
      const b = await readBody(req);
      const username = String(b.username || "").trim().toLowerCase();
      const password = String(b.password || "");
      const user = db.prepare("SELECT * FROM admin_users WHERE username = ?").get(username);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJSON(res, 401, { error: "Invalid username or password." });
      }
      const sess = createSession(user.id, user.displayName);
      return sendJSON(res, 200, { ok: true, displayName: user.displayName, token: sess.token }, { "Set-Cookie": sess.cookie });
    }

    if (method === "POST" && p === "/api/auth/logout") {
      const cookie = clearSessionCookie(req);
      return sendJSON(res, 200, { ok: true }, { "Set-Cookie": cookie });
    }

    /* ---------------- SSE EVENTS ---------------- */
    if (method === "GET" && p === "/api/events") {
      if (!requireAdmin(req, res, parsed)) return;
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive"
      });
      res.write("data: {\"type\":\"connected\"}\n\n");
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    if (method === "GET" && p === "/api/health") {
      return sendJSON(res, 200, { ok: true, db: "sqlite", version: "2.2.0", path: DB_PATH, timestamp: Date.now() });
    }

    if (method === "GET" && p === "/api/version") {
      return sendJSON(res, 200, {
        version: "2.2.0",
        notes: "Smooth Android scrolling, crisp mobile cards, and direct in-app updates.",
        webUrl: "",
        apkAdminUrl: "",
        apkCustomerUrl: "",
        timestamp: Date.now()
      });
    }

    /* ---------------- ADMIN PROTECTED ROUTES ---------------- */
    if (method === "GET" && p === "/api/bootstrap") {
      if (!requireAdmin(req, res)) return;
      return sendJSON(res, 200, getAllState());
    }

    if (method === "GET" && p === "/api/trips") {
      if (!requireAdmin(req, res)) return;
      const rows = db.prepare("SELECT * FROM trips ORDER BY date DESC, updatedAt DESC").all().map(mapTripRow);
      return sendJSON(res, 200, rows);
    }

    if (method === "POST" && p === "/api/trips") {
      if (!requireAdmin(req, res)) return;
      const b = await readBody(req);
      const customer = String(b.customer || "").trim();
      const fromLoc = String(b.from || "").trim();
      const toLoc = String(b.to || "").trim();
      const date = String(b.date || todayISO()).trim();
      if (!customer || !fromLoc || !toLoc) return sendJSON(res, 400, { error: "Customer, origin, and destination are required." });

      const id = "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const ref = nextTripRef();
      const status = VALID_STATUSES.has(b.status) ? b.status : "scheduled";
      const driverId = String(b.driverId || "");
      let driverName = String(b.driverName || "");
      if (driverId) {
        const w = db.prepare("SELECT name FROM workers WHERE id = ?").get(driverId);
        if (w) driverName = w.name;
      }
      const now = Date.now();
      db.prepare(`
        INSERT INTO trips (id, ref, customer, customerKey, fromLoc, toLoc, truck, driverId, driverName, helperId, cargo, weightT, freight, date, eta, status, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, ref, customer, customer.toLowerCase(), fromLoc, toLoc,
        String(b.truck || "").trim().toUpperCase(), driverId, driverName, String(b.helperId || ""),
        String(b.cargo || "").trim(), Number(b.weightT) || 0, Number(b.freight) || 0,
        date, String(b.eta || ""), status, now
      );
      broadcast("trips");
      return sendJSON(res, 201, mapTripRow(db.prepare("SELECT * FROM trips WHERE id = ?").get(id)));
    }

    if (p.startsWith("/api/trips/")) {
      if (!requireAdmin(req, res)) return;
      const parts = p.split("/").filter(Boolean);
      const id = decodeURIComponent(parts[2] || "");
      const existing = db.prepare("SELECT * FROM trips WHERE id = ?").get(id);
      if (!existing) return sendJSON(res, 404, { error: "Trip not found." });

      if (method === "PATCH" && parts[3] === "status") {
        const b = await readBody(req);
        if (!VALID_STATUSES.has(b.status)) return sendJSON(res, 400, { error: "Invalid trip status." });
        db.prepare("UPDATE trips SET status = ?, updatedAt = ? WHERE id = ?").run(b.status, Date.now(), id);
        broadcast("trips");
        return sendJSON(res, 200, mapTripRow(db.prepare("SELECT * FROM trips WHERE id = ?").get(id)));
      }

      if (method === "PUT" && parts.length === 3) {
        const b = await readBody(req);
        const customer = String(b.customer || "").trim();
        const fromLoc = String(b.from || "").trim();
        const toLoc = String(b.to || "").trim();
        if (!customer || !fromLoc || !toLoc) return sendJSON(res, 400, { error: "Customer, origin, and destination are required." });
        const status = VALID_STATUSES.has(b.status) ? b.status : existing.status;
        const driverId = String(b.driverId || "");
        let driverName = String(b.driverName || "");
        if (driverId) {
          const w = db.prepare("SELECT name FROM workers WHERE id = ?").get(driverId);
          if (w) driverName = w.name;
        }
        db.prepare(`
          UPDATE trips SET customer=?, customerKey=?, fromLoc=?, toLoc=?, truck=?, driverId=?, driverName=?, helperId=?, cargo=?, weightT=?, freight=?, date=?, eta=?, status=?, updatedAt=?
          WHERE id=?
        `).run(
          customer, customer.toLowerCase(), fromLoc, toLoc,
          String(b.truck || "").trim().toUpperCase(), driverId, driverName, String(b.helperId || ""),
          String(b.cargo || "").trim(), Number(b.weightT) || 0, Number(b.freight) || 0,
          String(b.date || existing.date), String(b.eta || ""), status, Date.now(), id
        );
        broadcast("trips");
        return sendJSON(res, 200, mapTripRow(db.prepare("SELECT * FROM trips WHERE id = ?").get(id)));
      }

      if (method === "DELETE" && parts.length === 3) {
        db.prepare("DELETE FROM trips WHERE id = ?").run(id);
        broadcast("trips");
        return sendJSON(res, 200, { ok: true });
      }
    }

    if (method === "GET" && p === "/api/trucks") {
      if (!requireAdmin(req, res)) return;
      return sendJSON(res, 200, db.prepare("SELECT * FROM trucks ORDER BY number ASC").all());
    }

    if (method === "POST" && p === "/api/trucks") {
      if (!requireAdmin(req, res)) return;
      const b = await readBody(req);
      const number = String(b.number || "").trim().toUpperCase();
      if (!truckKey(number)) return sendJSON(res, 400, { error: "Enter a valid truck number." });
      const dup = db.prepare("SELECT id, number FROM trucks").all().find(x => truckKey(x.number) === truckKey(number));
      if (dup) return sendJSON(res, 409, { error: "This truck is already in the fleet." });

      const id = "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const cond = VALID_CONDITIONS.has(b.condition) ? b.condition : "good";
      db.prepare(`
        INSERT INTO trucks (id, number, model, condition, notes, lastService, nextService, insurance, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, number, String(b.model || "").trim(), cond, String(b.notes || "").trim(), String(b.lastService || ""), String(b.nextService || ""), String(b.insurance || ""), Date.now());
      broadcast("trucks");
      return sendJSON(res, 201, db.prepare("SELECT * FROM trucks WHERE id = ?").get(id));
    }

    if (p.startsWith("/api/trucks/")) {
      if (!requireAdmin(req, res)) return;
      const id = decodeURIComponent(p.slice("/api/trucks/".length));
      const existing = db.prepare("SELECT * FROM trucks WHERE id = ?").get(id);
      if (!existing) return sendJSON(res, 404, { error: "Truck not found." });

      if (method === "PUT") {
        const b = await readBody(req);
        const number = String(b.number || "").trim().toUpperCase();
        if (!truckKey(number)) return sendJSON(res, 400, { error: "Enter a valid truck number." });
        const dup = db.prepare("SELECT id, number FROM trucks WHERE id != ?").all(id).find(x => truckKey(x.number) === truckKey(number));
        if (dup) return sendJSON(res, 409, { error: "Another vehicle already has this truck number." });
        const cond = VALID_CONDITIONS.has(b.condition) ? b.condition : existing.condition;
        db.prepare(`
          UPDATE trucks SET number=?, model=?, condition=?, notes=?, lastService=?, nextService=?, insurance=?, updatedAt=? WHERE id=?
        `).run(number, String(b.model || "").trim(), cond, String(b.notes || "").trim(), String(b.lastService || ""), String(b.nextService || ""), String(b.insurance || ""), Date.now(), id);
        broadcast("trucks");
        return sendJSON(res, 200, db.prepare("SELECT * FROM trucks WHERE id = ?").get(id));
      }

      if (method === "DELETE") {
        db.prepare("DELETE FROM trucks WHERE id = ?").run(id);
        broadcast("trucks");
        return sendJSON(res, 200, { ok: true });
      }
    }

    if (method === "GET" && p === "/api/workers") {
      if (!requireAdmin(req, res)) return;
      return sendJSON(res, 200, db.prepare("SELECT * FROM workers ORDER BY name ASC").all());
    }

    if (method === "POST" && p === "/api/workers") {
      if (!requireAdmin(req, res)) return;
      const b = await readBody(req);
      const name = String(b.name || "").trim();
      if (!name) return sendJSON(res, 400, { error: "Worker name is required." });
      const id = "w" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      db.prepare(`
        INSERT INTO workers (id, name, role, phone, truck, tripRate, joined, userId, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
      `).run(id, name, String(b.role || "Driver"), String(b.phone || "").trim(), String(b.truck || "").trim().toUpperCase(), Number(b.tripRate) || 0, String(b.joined || todayISO()), Date.now());
      broadcast("workers");
      return sendJSON(res, 201, db.prepare("SELECT * FROM workers WHERE id = ?").get(id));
    }

    if (p.startsWith("/api/workers/")) {
      if (!requireAdmin(req, res)) return;
      const parts = p.split("/").filter(Boolean);
      const id = decodeURIComponent(parts[2] || "");
      const existing = db.prepare("SELECT * FROM workers WHERE id = ?").get(id);
      if (!existing) return sendJSON(res, 404, { error: "Worker not found." });

      if (method === "GET" && parts[3] === "statement") {
        return sendJSON(res, 200, { statement: buildWorkerStatement(existing) });
      }

      if (method === "PUT" && parts.length === 3) {
        const b = await readBody(req);
        const name = String(b.name || "").trim();
        if (!name) return sendJSON(res, 400, { error: "Worker name is required." });
        db.prepare(`
          UPDATE workers SET name=?, role=?, phone=?, truck=?, tripRate=?, joined=?, updatedAt=? WHERE id=?
        `).run(name, String(b.role || "Driver"), String(b.phone || "").trim(), String(b.truck || "").trim().toUpperCase(), Number(b.tripRate) || 0, String(b.joined || existing.joined), Date.now(), id);
        db.prepare("UPDATE trips SET driverName = ? WHERE driverId = ?").run(name, id);
        broadcast("workers");
        return sendJSON(res, 200, db.prepare("SELECT * FROM workers WHERE id = ?").get(id));
      }

      if (method === "DELETE" && parts.length === 3) {
        db.prepare("DELETE FROM workers WHERE id = ?").run(id);
        db.prepare("DELETE FROM salaries WHERE workerId = ?").run(id);
        broadcast("workers");
        return sendJSON(res, 200, { ok: true });
      }
    }

    if (method === "POST" && p === "/api/salaries/mark-all") {
      if (!requireAdmin(req, res)) return;
      const b = await readBody(req);
      const month = String(b.month || thisMonth());
      const state = getAllState();
      const salaryMap = Object.fromEntries(state.salaries.map(s => [s.id, s]));
      const today = todayISO();
      const now = Date.now();
      const upsert = db.prepare(`
        INSERT INTO salaries (id, workerId, month, amount, status, paidOn, updatedAt)
        VALUES (?, ?, ?, ?, 'paid', ?, ?)
        ON CONFLICT(id) DO UPDATE SET amount=excluded.amount, status='paid', paidOn=excluded.paidOn, updatedAt=excluded.updatedAt
      `);
      db.exec("BEGIN");
      try {
        for (const w of state.workers) {
          if ((w.joined || "0000").slice(0, 7) > month) continue;
          const key = w.id + "_" + month;
          if (salaryMap[key] && salaryMap[key].status === "paid") continue;
          const pay = calcWorkerPay(w, month, state.trips, salaryMap);
          upsert.run(key, w.id, month, pay.live, today, now);
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      broadcast("salaries");
      return sendJSON(res, 200, { ok: true });
    }

    if (method === "PUT" && p.startsWith("/api/salaries/")) {
      if (!requireAdmin(req, res)) return;
      const parts = p.split("/").filter(Boolean);
      const workerId = decodeURIComponent(parts[2] || "");
      const month = decodeURIComponent(parts[3] || "");
      const worker = db.prepare("SELECT * FROM workers WHERE id = ?").get(workerId);
      if (!worker || !/^\d{4}-\d{2}$/.test(month)) return sendJSON(res, 400, { error: "Invalid worker or month." });
      const b = await readBody(req);
      const paid = !!b.paid;
      const trips = db.prepare("SELECT * FROM trips").all().map(mapTripRow);
      const deliveredCount = trips.filter(t => t.status === "delivered" && (t.date || "").slice(0, 7) === month && (t.driverId === workerId || t.helperId === workerId)).length;
      const amount = deliveredCount * (Number(worker.tripRate) || 0);
      const key = workerId + "_" + month;
      const paidOn = paid ? todayISO() : "";
      db.prepare(`
        INSERT INTO salaries (id, workerId, month, amount, status, paidOn, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET amount=excluded.amount, status=excluded.status, paidOn=excluded.paidOn, updatedAt=excluded.updatedAt
      `).run(key, workerId, month, amount, paid ? "paid" : "pending", paidOn, Date.now());
      broadcast("salaries");
      return sendJSON(res, 200, db.prepare("SELECT * FROM salaries WHERE id = ?").get(key));
    }

    if (method === "GET" && p === "/api/company") {
      return sendJSON(res, 200, getCompany());
    }

    if (method === "PUT" && p === "/api/company") {
      if (!requireAdmin(req, res)) return;
      const b = await readBody(req);
      const name = String(b.name || "").trim() || "Saraswathi Enterprises";
      const coverage = Array.isArray(b.coverage) ? b.coverage.map(x => String(x).trim()).filter(Boolean) : [];
      const services = Array.isArray(b.services) ? b.services.map(x => String(x).trim()).filter(Boolean) : [];
      db.prepare(`
        UPDATE company_profile SET name=?, tagline=?, founder=?, founderRole=?, founderMessage=?, founded=?, fleet=?, city=?, coverage_json=?, services_json=?, phone=?, email=?, address=?, updatedAt=?
        WHERE id = 1
      `).run(
        name, String(b.tagline || "").trim(), String(b.founder || "").trim(),
        String(b.founderRole || "Founder").trim(), String(b.founderMessage || "").trim(),
        b.founded ? Number(b.founded) : null, b.fleet ? Number(b.fleet) : null,
        String(b.city || "").trim(), JSON.stringify(coverage), JSON.stringify(services),
        String(b.phone || "").trim(), String(b.email || "").trim(), String(b.address || "").trim(),
        Date.now()
      );
      broadcast("company");
      return sendJSON(res, 200, getCompany());
    }

    /* ---------------- CUSTOMER PUBLIC TRACKING ---------------- */
    if (method === "GET" && p === "/api/track") {
      const q = String(parsed.searchParams.get("q") || "").trim();
      if (!q) return sendJSON(res, 200, { items: [] });
      const refQ = q.toUpperCase().replace(/\s+/g, "-");
      const custQ = q.toLowerCase();
      const rows = db.prepare(`
        SELECT id, ref, customer, fromLoc, toLoc, truck, driverName, cargo, weightT, date, eta, status, updatedAt
        FROM trips
        WHERE ref = ? OR customerKey = ?
        ORDER BY date DESC, updatedAt DESC
        LIMIT 25
      `).all(refQ, custQ);
      const items = rows.map(r => ({
        id: r.id, ref: r.ref, customer: r.customer, from: r.fromLoc, to: r.toLoc,
        truck: r.truck, driverName: r.driverName, cargo: r.cargo, weightT: Number(r.weightT) || 0,
        date: r.date, eta: r.eta, status: r.status, updatedAt: r.updatedAt
      }));
      return sendJSON(res, 200, { items });
    }

    if (p.startsWith("/api/")) {
      return sendJSON(res, 404, { error: "API endpoint not found." });
    }

    return serveStatic(p, res);
  } catch (err) {
    console.error("[Server Error]", err);
    return sendJSON(res, 500, { error: err.message || "Internal server error" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Saraswathi Enterprises — Freight Desk running at http://127.0.0.1:${PORT}/admin`);
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const addr of addrs || []) {
      if (addr.family === "IPv4" && !addr.internal) {
        console.log(`Mobile / LAN (${name}): http://${addr.address}:${PORT}`);
      }
    }
  }
  console.log(`SQLite Database: ${DB_PATH}`);
});
