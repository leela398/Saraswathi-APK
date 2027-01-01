const crypto = require("node:crypto");
const { neon } = require("@neondatabase/serverless");

const APP_VERSION = "2.2.0";
const APP_UPDATE_NOTES = "Smooth Android scrolling, crisp mobile cards, and direct in-app updates.";
const APP_WEB_URL = "https://saraswathi-freight-desk.vercel.app";

/* ============================================================================
   NEON POSTGRES LAZY CONNECTION (SAFE WHEN ENV VARS AREN'T SET YET)
   ============================================================================ */
let _sql = null;
let _schemaReady = null;

function getDbUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING || "";
}

function getSql() {
  const url = getDbUrl();
  if (!url) {
    const err = new Error("DATABASE_URL is not configured. Connect a free Neon Postgres store in Vercel Dashboard → Storage.");
    err.statusCode = 503;
    throw err;
  }
  if (!_sql) _sql = neon(url);
  return _sql;
}

async function ensureSchema() {
  const sql = getSql();
  if (_schemaReady) return _schemaReady;
  _schemaReady = (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS admin_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL DEFAULT 'Owner',
        password_hash TEXT NOT NULL,
        created_at BIGINT NOT NULL
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        subject_id TEXT NOT NULL,
        display_name TEXT NOT NULL,
        created_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS company_profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        name TEXT NOT NULL DEFAULT 'Saraswathi Enterprises',
        tagline TEXT NOT NULL DEFAULT '',
        founder TEXT NOT NULL DEFAULT '',
        founder_role TEXT NOT NULL DEFAULT 'Founder',
        founder_message TEXT NOT NULL DEFAULT '',
        founded INTEGER,
        fleet INTEGER,
        city TEXT NOT NULL DEFAULT '',
        coverage_json TEXT NOT NULL DEFAULT '[]',
        services_json TEXT NOT NULL DEFAULT '[]',
        phone TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        updated_at BIGINT NOT NULL DEFAULT 0
      )
    `;
    await sql`
      INSERT INTO company_profile (id, name, founder_role, updated_at)
      VALUES (1, 'Saraswathi Enterprises', 'Founder', 0)
      ON CONFLICT (id) DO NOTHING
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS trucks (
        id TEXT PRIMARY KEY,
        number TEXT NOT NULL UNIQUE,
        model TEXT NOT NULL DEFAULT '',
        condition TEXT NOT NULL DEFAULT 'good',
        notes TEXT NOT NULL DEFAULT '',
        last_service TEXT NOT NULL DEFAULT '',
        next_service TEXT NOT NULL DEFAULT '',
        insurance TEXT NOT NULL DEFAULT '',
        updated_at BIGINT NOT NULL
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS workers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'Driver',
        phone TEXT NOT NULL DEFAULT '',
        truck TEXT NOT NULL DEFAULT '',
        trip_rate DOUBLE PRECISION NOT NULL DEFAULT 0,
        joined TEXT NOT NULL DEFAULT '',
        user_id TEXT,
        updated_at BIGINT NOT NULL
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS trips (
        id TEXT PRIMARY KEY,
        ref TEXT NOT NULL UNIQUE,
        customer TEXT NOT NULL,
        customer_key TEXT NOT NULL,
        from_loc TEXT NOT NULL,
        to_loc TEXT NOT NULL,
        truck TEXT NOT NULL DEFAULT '',
        driver_id TEXT NOT NULL DEFAULT '',
        driver_name TEXT NOT NULL DEFAULT '',
        helper_id TEXT NOT NULL DEFAULT '',
        cargo TEXT NOT NULL DEFAULT '',
        weight_t DOUBLE PRECISION DEFAULT 0,
        freight DOUBLE PRECISION DEFAULT 0,
        date TEXT NOT NULL,
        eta TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'scheduled',
        updated_at BIGINT NOT NULL
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS salaries (
        id TEXT PRIMARY KEY,
        worker_id TEXT NOT NULL,
        month TEXT NOT NULL,
        amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        paid_on TEXT NOT NULL DEFAULT '',
        updated_at BIGINT NOT NULL
      )
    `;
  })().catch((err) => {
    _schemaReady = null;
    throw err;
  });
  return _schemaReady;
}

/* ============================================================================
   AUTH & PASSWORD HELPERS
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

async function getSession(req, parsedUrl) {
  const headerToken = req.headers["x-session-token"];
  const queryToken = parsedUrl ? parsedUrl.searchParams.get("token") : null;
  const cookies = parseCookies(req);
  const token = (typeof headerToken === "string" && headerToken.trim()) || (queryToken && queryToken.trim()) || cookies[COOKIE_NAME];
  if (!token) return null;
  const sql = getSql();
  const rows = await sql`SELECT token, role, subject_id, display_name, expires_at FROM sessions WHERE token = ${token} AND role = 'admin' LIMIT 1`;
  const row = rows[0];
  if (!row) return null;
  if (Number(row.expires_at) < Date.now()) {
    await sql`DELETE FROM sessions WHERE token = ${token}`;
    return null;
  }
  return {
    token: row.token,
    role: row.role,
    subjectId: row.subject_id,
    displayName: row.display_name,
    expiresAt: Number(row.expires_at)
  };
}

async function createSession(subjectId, displayName) {
  const sql = getSql();
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  await sql`
    INSERT INTO sessions (token, role, subject_id, display_name, created_at, expires_at)
    VALUES (${token}, 'admin', ${subjectId}, ${displayName}, ${now}, ${expiresAt})
  `;
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const isProd = !!process.env.VERCEL;
  return {
    token,
    cookie: `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isProd ? "; Secure" : ""}`
  };
}

async function clearSessionCookie(req) {
  const headerToken = req.headers["x-session-token"];
  const cookies = parseCookies(req);
  const token = (typeof headerToken === "string" && headerToken.trim()) || cookies[COOKIE_NAME];
  if (token) {
    const sql = getSql();
    await sql`DELETE FROM sessions WHERE token = ${token}`;
  }
  const isProd = !!process.env.VERCEL;
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isProd ? "; Secure" : ""}`;
}

async function adminCount() {
  const sql = getSql();
  const rows = await sql`SELECT COUNT(*)::int AS c FROM admin_users`;
  return rows[0]?.c || 0;
}

/* ============================================================================
   DOMAIN HELPERS & MAPPERS
   ============================================================================ */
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
    customerKey: r.customer_key,
    from: r.from_loc,
    to: r.to_loc,
    truck: r.truck,
    driverId: r.driver_id,
    driverName: r.driver_name,
    helperId: r.helper_id,
    cargo: r.cargo,
    weightT: Number(r.weight_t) || 0,
    freight: Number(r.freight) || 0,
    date: r.date,
    eta: r.eta,
    status: r.status,
    updatedAt: Number(r.updated_at) || 0
  };
}

function mapTruckRow(r) {
  return {
    id: r.id,
    number: r.number,
    model: r.model,
    condition: r.condition,
    notes: r.notes,
    lastService: r.last_service,
    nextService: r.next_service,
    insurance: r.insurance,
    updatedAt: Number(r.updated_at) || 0
  };
}

function mapWorkerRow(r) {
  return {
    id: r.id,
    name: r.name,
    role: r.role,
    phone: r.phone,
    truck: r.truck,
    tripRate: Number(r.trip_rate) || 0,
    joined: r.joined,
    userId: r.user_id || null,
    updatedAt: Number(r.updated_at) || 0
  };
}

function mapSalaryRow(r) {
  return {
    id: r.id,
    workerId: r.worker_id,
    month: r.month,
    amount: Number(r.amount) || 0,
    status: r.status,
    paidOn: r.paid_on,
    updatedAt: Number(r.updated_at) || 0
  };
}

async function getCompany() {
  const sql = getSql();
  const rows = await sql`SELECT * FROM company_profile WHERE id = 1 LIMIT 1`;
  const r = rows[0];
  if (!r) return { name: "Saraswathi Enterprises", founderRole: "Founder", coverage: [], services: [] };
  let coverage = [], services = [];
  try { coverage = JSON.parse(r.coverage_json || "[]"); } catch {}
  try { services = JSON.parse(r.services_json || "[]"); } catch {}
  return {
    name: r.name || "Saraswathi Enterprises",
    tagline: r.tagline || "",
    founder: r.founder || "",
    founderRole: r.founder_role || "Founder",
    founderMessage: r.founder_message || "",
    founded: r.founded || "",
    fleet: r.fleet || "",
    city: r.city || "",
    coverage,
    services,
    phone: r.phone || "",
    email: r.email || "",
    address: r.address || "",
    updatedAt: Number(r.updated_at) || 0
  };
}

async function getAllState() {
  const sql = getSql();
  const [company, tripRows, truckRows, workerRows, salaryRows] = await Promise.all([
    getCompany(),
    sql`SELECT * FROM trips ORDER BY date DESC, updated_at DESC`,
    sql`SELECT * FROM trucks ORDER BY number ASC`,
    sql`SELECT * FROM workers ORDER BY name ASC`,
    sql`SELECT * FROM salaries`
  ]);
  return {
    company,
    trips: tripRows.map(mapTripRow),
    trucks: truckRows.map(mapTruckRow),
    workers: workerRows.map(mapWorkerRow),
    salaries: salaryRows.map(mapSalaryRow)
  };
}

async function nextTripRef() {
  const sql = getSql();
  const rows = await sql`SELECT ref FROM trips`;
  let max = 1000;
  for (const r of rows) {
    const m = /(\d+)$/.exec(r.ref || "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return "TRP-" + (max + 1);
}

function calcWorkerPay(worker, month, trips, salaryMap) {
  const delivered = trips.filter((t) =>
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

async function buildWorkerStatement(worker) {
  const sql = getSql();
  const [tripRows, salaryRows] = await Promise.all([
    sql`SELECT * FROM trips WHERE driver_id = ${worker.id} OR helper_id = ${worker.id} ORDER BY date DESC, ref DESC`,
    sql`SELECT * FROM salaries WHERE worker_id = ${worker.id}`
  ]);
  const allTrips = tripRows.map(mapTripRow);
  const salaries = salaryRows.map(mapSalaryRow);
  const salaryMap = Object.fromEntries(salaries.map((s) => [s.id, s]));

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

  const months = Array.from(monthSet).sort((a, b) => b.localeCompare(a)).slice(0, 6).map((m) => {
    const pay = calcWorkerPay(worker, m, allTrips, salaryMap);
    return { month: m, n: pay.n, rate: pay.rate, total: pay.total, paid: pay.paid, paidOn: pay.paidOn };
  });

  return {
    name: worker.name,
    role: worker.role,
    truck: worker.truck || "",
    terms: `${formatINR(worker.tripRate)} per trip`,
    months,
    trips: allTrips.slice(0, 15).map((t) => ({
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
   HTTP HELPERS
   ============================================================================ */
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
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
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

async function requireAdmin(req, res, parsedUrl) {
  const sess = await getSession(req, parsedUrl);
  if (!sess) {
    sendJSON(res, 401, { error: "Admin login required." });
    return null;
  }
  return sess;
}

/* ============================================================================
   VERCEL SERVERLESS HANDLER
   ============================================================================ */
module.exports = async function handler(req, res) {
  setCorsHeaders(req, res);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsed = new URL(req.url, `https://${req.headers.host || "localhost"}`);
  const p = parsed.pathname;
  const method = req.method;

  try {
    if (method === "GET" && p === "/api/health") {
      const hasDb = !!getDbUrl();
      if (!hasDb) {
        return sendJSON(res, 503, { ok: false, db: "postgres", version: APP_VERSION, error: "DATABASE_URL not configured", timestamp: Date.now() });
      }
      await ensureSchema();
      return sendJSON(res, 200, { ok: true, db: "postgres", version: APP_VERSION, timestamp: Date.now() });
    }

    if (method === "GET" && p === "/api/version") {
      return sendJSON(res, 200, {
        version: APP_VERSION,
        notes: APP_UPDATE_NOTES,
        webUrl: APP_WEB_URL,
        apkAdminUrl: process.env.APK_ADMIN_URL || "",
        apkCustomerUrl: process.env.APK_CUSTOMER_URL || "",
        timestamp: Date.now()
      });
    }

    if (method === "GET" && p === "/api/events") {
      // Serverless functions do not maintain persistent shared SSE client sets;
      // return a single clean SSE connected frame and let client reconnect gently.
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive"
      });
      res.write("retry: 15000\ndata: {\"type\":\"connected\"}\n\n");
      res.end();
      return;
    }

    await ensureSchema();
    const sql = getSql();

    /* ---------------- AUTH ---------------- */
    if (method === "GET" && p === "/api/auth/session") {
      const sess = await getSession(req, parsed);
      const [count, company] = await Promise.all([adminCount(), getCompany()]);
      return sendJSON(res, 200, {
        authenticated: !!sess,
        displayName: sess ? sess.displayName : null,
        needsAdminSetup: count === 0,
        company
      });
    }

    if (method === "POST" && p === "/api/auth/admin-setup") {
      if ((await adminCount()) > 0) return sendJSON(res, 403, { error: "Admin account already exists. Please sign in." });
      const b = await readBody(req);
      const username = String(b.username || "").trim().toLowerCase();
      const displayName = String(b.displayName || "").trim() || username;
      const password = String(b.password || "");
      if (username.length < 3) return sendJSON(res, 400, { error: "Username must be at least 3 characters." });
      if (password.length < 6) return sendJSON(res, 400, { error: "Password must be at least 6 characters." });

      const id = "adm_" + crypto.randomBytes(6).toString("hex");
      await sql`
        INSERT INTO admin_users (id, username, display_name, password_hash, created_at)
        VALUES (${id}, ${username}, ${displayName}, ${hashPassword(password)}, ${Date.now()})
      `;
      const sess = await createSession(id, displayName);
      return sendJSON(res, 201, { ok: true, displayName, token: sess.token }, { "Set-Cookie": sess.cookie });
    }

    if (method === "POST" && p === "/api/auth/admin-login") {
      const b = await readBody(req);
      const username = String(b.username || "").trim().toLowerCase();
      const password = String(b.password || "");
      const rows = await sql`SELECT * FROM admin_users WHERE username = ${username} LIMIT 1`;
      const user = rows[0];
      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJSON(res, 401, { error: "Invalid username or password." });
      }
      const sess = await createSession(user.id, user.display_name);
      return sendJSON(res, 200, { ok: true, displayName: user.display_name, token: sess.token }, { "Set-Cookie": sess.cookie });
    }

    if (method === "POST" && p === "/api/auth/logout") {
      const cookie = await clearSessionCookie(req);
      return sendJSON(res, 200, { ok: true }, { "Set-Cookie": cookie });
    }

    /* ---------------- PUBLIC COMPANY & TRACKING ---------------- */
    if (method === "GET" && p === "/api/company") {
      return sendJSON(res, 200, await getCompany());
    }

    if (method === "GET" && p === "/api/track") {
      const q = String(parsed.searchParams.get("q") || "").trim();
      if (!q) return sendJSON(res, 200, { items: [] });
      const refQ = q.toUpperCase().replace(/\s+/g, "-");
      const custQ = q.toLowerCase();
      const rows = await sql`
        SELECT id, ref, customer, from_loc, to_loc, truck, driver_name, cargo, weight_t, date, eta, status, updated_at
        FROM trips
        WHERE ref = ${refQ} OR customer_key = ${custQ}
        ORDER BY date DESC, updated_at DESC
        LIMIT 25
      `;
      const items = rows.map((r) => ({
        id: r.id, ref: r.ref, customer: r.customer, from: r.from_loc, to: r.to_loc,
        truck: r.truck, driverName: r.driver_name, cargo: r.cargo, weightT: Number(r.weight_t) || 0,
        date: r.date, eta: r.eta, status: r.status, updatedAt: Number(r.updated_at) || 0
      }));
      return sendJSON(res, 200, { items });
    }

    /* ---------------- ADMIN PROTECTED ROUTES ---------------- */
    if (method === "GET" && p === "/api/bootstrap") {
      if (!(await requireAdmin(req, res, parsed))) return;
      return sendJSON(res, 200, await getAllState());
    }

    if (method === "GET" && p === "/api/trips") {
      if (!(await requireAdmin(req, res, parsed))) return;
      const rows = await sql`SELECT * FROM trips ORDER BY date DESC, updated_at DESC`;
      return sendJSON(res, 200, rows.map(mapTripRow));
    }

    if (method === "POST" && p === "/api/trips") {
      if (!(await requireAdmin(req, res, parsed))) return;
      const b = await readBody(req);
      const customer = String(b.customer || "").trim();
      const fromLoc = String(b.from || "").trim();
      const toLoc = String(b.to || "").trim();
      const date = String(b.date || todayISO()).trim();
      if (!customer || !fromLoc || !toLoc) return sendJSON(res, 400, { error: "Customer, origin, and destination are required." });

      const id = "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const ref = await nextTripRef();
      const status = VALID_STATUSES.has(b.status) ? b.status : "scheduled";
      const driverId = String(b.driverId || "");
      let driverName = String(b.driverName || "");
      if (driverId) {
        const wRows = await sql`SELECT name FROM workers WHERE id = ${driverId} LIMIT 1`;
        if (wRows[0]) driverName = wRows[0].name;
      }
      const now = Date.now();
      const rows = await sql`
        INSERT INTO trips (id, ref, customer, customer_key, from_loc, to_loc, truck, driver_id, driver_name, helper_id, cargo, weight_t, freight, date, eta, status, updated_at)
        VALUES (${id}, ${ref}, ${customer}, ${customer.toLowerCase()}, ${fromLoc}, ${toLoc},
          ${String(b.truck || "").trim().toUpperCase()}, ${driverId}, ${driverName}, ${String(b.helperId || "")},
          ${String(b.cargo || "").trim()}, ${Number(b.weightT) || 0}, ${Number(b.freight) || 0},
          ${date}, ${String(b.eta || "")}, ${status}, ${now})
        RETURNING *
      `;
      return sendJSON(res, 201, mapTripRow(rows[0]));
    }

    if (p.startsWith("/api/trips/")) {
      if (!(await requireAdmin(req, res, parsed))) return;
      const parts = p.split("/").filter(Boolean);
      const id = decodeURIComponent(parts[2] || "");
      const existingRows = await sql`SELECT * FROM trips WHERE id = ${id} LIMIT 1`;
      const existing = existingRows[0];
      if (!existing) return sendJSON(res, 404, { error: "Trip not found." });

      if (method === "PATCH" && parts[3] === "status") {
        const b = await readBody(req);
        if (!VALID_STATUSES.has(b.status)) return sendJSON(res, 400, { error: "Invalid trip status." });
        const rows = await sql`UPDATE trips SET status = ${b.status}, updated_at = ${Date.now()} WHERE id = ${id} RETURNING *`;
        return sendJSON(res, 200, mapTripRow(rows[0]));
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
          const wRows = await sql`SELECT name FROM workers WHERE id = ${driverId} LIMIT 1`;
          if (wRows[0]) driverName = wRows[0].name;
        }
        const rows = await sql`
          UPDATE trips SET customer=${customer}, customer_key=${customer.toLowerCase()}, from_loc=${fromLoc}, to_loc=${toLoc},
            truck=${String(b.truck || "").trim().toUpperCase()}, driver_id=${driverId}, driver_name=${driverName}, helper_id=${String(b.helperId || "")},
            cargo=${String(b.cargo || "").trim()}, weight_t=${Number(b.weightT) || 0}, freight=${Number(b.freight) || 0},
            date=${String(b.date || existing.date)}, eta=${String(b.eta || "")}, status=${status}, updated_at=${Date.now()}
          WHERE id=${id}
          RETURNING *
        `;
        return sendJSON(res, 200, mapTripRow(rows[0]));
      }

      if (method === "DELETE" && parts.length === 3) {
        await sql`DELETE FROM trips WHERE id = ${id}`;
        return sendJSON(res, 200, { ok: true });
      }
    }

    if (method === "GET" && p === "/api/trucks") {
      if (!(await requireAdmin(req, res, parsed))) return;
      const rows = await sql`SELECT * FROM trucks ORDER BY number ASC`;
      return sendJSON(res, 200, rows.map(mapTruckRow));
    }

    if (method === "POST" && p === "/api/trucks") {
      if (!(await requireAdmin(req, res, parsed))) return;
      const b = await readBody(req);
      const number = String(b.number || "").trim().toUpperCase();
      if (!truckKey(number)) return sendJSON(res, 400, { error: "Enter a valid truck number." });
      const allTrucks = await sql`SELECT id, number FROM trucks`;
      if (allTrucks.find((x) => truckKey(x.number) === truckKey(number))) {
        return sendJSON(res, 409, { error: "This truck is already in the fleet." });
      }

      const id = "k" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const cond = VALID_CONDITIONS.has(b.condition) ? b.condition : "good";
      const rows = await sql`
        INSERT INTO trucks (id, number, model, condition, notes, last_service, next_service, insurance, updated_at)
        VALUES (${id}, ${number}, ${String(b.model || "").trim()}, ${cond}, ${String(b.notes || "").trim()},
          ${String(b.lastService || "")}, ${String(b.nextService || "")}, ${String(b.insurance || "")}, ${Date.now()})
        RETURNING *
      `;
      return sendJSON(res, 201, mapTruckRow(rows[0]));
    }

    if (p.startsWith("/api/trucks/")) {
      if (!(await requireAdmin(req, res, parsed))) return;
      const id = decodeURIComponent(p.slice("/api/trucks/".length));
      const existingRows = await sql`SELECT * FROM trucks WHERE id = ${id} LIMIT 1`;
      const existing = existingRows[0];
      if (!existing) return sendJSON(res, 404, { error: "Truck not found." });

      if (method === "PUT") {
        const b = await readBody(req);
        const number = String(b.number || "").trim().toUpperCase();
        if (!truckKey(number)) return sendJSON(res, 400, { error: "Enter a valid truck number." });
        const others = await sql`SELECT id, number FROM trucks WHERE id != ${id}`;
        if (others.find((x) => truckKey(x.number) === truckKey(number))) {
          return sendJSON(res, 409, { error: "Another vehicle already has this truck number." });
        }
        const cond = VALID_CONDITIONS.has(b.condition) ? b.condition : existing.condition;
        const rows = await sql`
          UPDATE trucks SET number=${number}, model=${String(b.model || "").trim()}, condition=${cond}, notes=${String(b.notes || "").trim()},
            last_service=${String(b.lastService || "")}, next_service=${String(b.nextService || "")}, insurance=${String(b.insurance || "")}, updated_at=${Date.now()}
          WHERE id=${id}
          RETURNING *
        `;
        return sendJSON(res, 200, mapTruckRow(rows[0]));
      }

      if (method === "DELETE") {
        await sql`DELETE FROM trucks WHERE id = ${id}`;
        return sendJSON(res, 200, { ok: true });
      }
    }

    if (method === "GET" && p === "/api/workers") {
      if (!(await requireAdmin(req, res, parsed))) return;
      const rows = await sql`SELECT * FROM workers ORDER BY name ASC`;
      return sendJSON(res, 200, rows.map(mapWorkerRow));
    }

    if (method === "POST" && p === "/api/workers") {
      if (!(await requireAdmin(req, res, parsed))) return;
      const b = await readBody(req);
      const name = String(b.name || "").trim();
      if (!name) return sendJSON(res, 400, { error: "Worker name is required." });
      const id = "w" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const rows = await sql`
        INSERT INTO workers (id, name, role, phone, truck, trip_rate, joined, user_id, updated_at)
        VALUES (${id}, ${name}, ${String(b.role || "Driver")}, ${String(b.phone || "").trim()},
          ${String(b.truck || "").trim().toUpperCase()}, ${Number(b.tripRate) || 0}, ${String(b.joined || todayISO())}, NULL, ${Date.now()})
        RETURNING *
      `;
      return sendJSON(res, 201, mapWorkerRow(rows[0]));
    }

    if (p.startsWith("/api/workers/")) {
      if (!(await requireAdmin(req, res, parsed))) return;
      const parts = p.split("/").filter(Boolean);
      const id = decodeURIComponent(parts[2] || "");
      const existingRows = await sql`SELECT * FROM workers WHERE id = ${id} LIMIT 1`;
      if (!existingRows[0]) return sendJSON(res, 404, { error: "Worker not found." });
      const existing = mapWorkerRow(existingRows[0]);

      if (method === "GET" && parts[3] === "statement") {
        return sendJSON(res, 200, { statement: await buildWorkerStatement(existing) });
      }

      if (method === "PUT" && parts.length === 3) {
        const b = await readBody(req);
        const name = String(b.name || "").trim();
        if (!name) return sendJSON(res, 400, { error: "Worker name is required." });
        const rows = await sql`
          UPDATE workers SET name=${name}, role=${String(b.role || "Driver")}, phone=${String(b.phone || "").trim()},
            truck=${String(b.truck || "").trim().toUpperCase()}, trip_rate=${Number(b.tripRate) || 0},
            joined=${String(b.joined || existing.joined)}, updated_at=${Date.now()}
          WHERE id=${id}
          RETURNING *
        `;
        await sql`UPDATE trips SET driver_name = ${name} WHERE driver_id = ${id}`;
        return sendJSON(res, 200, mapWorkerRow(rows[0]));
      }

      if (method === "DELETE" && parts.length === 3) {
        await sql`DELETE FROM workers WHERE id = ${id}`;
        await sql`DELETE FROM salaries WHERE worker_id = ${id}`;
        return sendJSON(res, 200, { ok: true });
      }
    }

    if (method === "POST" && p === "/api/salaries/mark-all") {
      if (!(await requireAdmin(req, res, parsed))) return;
      const b = await readBody(req);
      const month = String(b.month || thisMonth());
      const state = await getAllState();
      const salaryMap = Object.fromEntries(state.salaries.map((s) => [s.id, s]));
      const today = todayISO();
      const now = Date.now();
      for (const w of state.workers) {
        if ((w.joined || "0000").slice(0, 7) > month) continue;
        const key = w.id + "_" + month;
        if (salaryMap[key] && salaryMap[key].status === "paid") continue;
        const pay = calcWorkerPay(w, month, state.trips, salaryMap);
        await sql`
          INSERT INTO salaries (id, worker_id, month, amount, status, paid_on, updated_at)
          VALUES (${key}, ${w.id}, ${month}, ${pay.live}, 'paid', ${today}, ${now})
          ON CONFLICT (id) DO UPDATE SET amount = EXCLUDED.amount, status = 'paid', paid_on = EXCLUDED.paid_on, updated_at = EXCLUDED.updated_at
        `;
      }
      return sendJSON(res, 200, { ok: true });
    }

    if (method === "PUT" && p.startsWith("/api/salaries/")) {
      if (!(await requireAdmin(req, res, parsed))) return;
      const parts = p.split("/").filter(Boolean);
      const workerId = decodeURIComponent(parts[2] || "");
      const month = decodeURIComponent(parts[3] || "");
      const wRows = await sql`SELECT * FROM workers WHERE id = ${workerId} LIMIT 1`;
      if (!wRows[0] || !/^\d{4}-\d{2}$/.test(month)) return sendJSON(res, 400, { error: "Invalid worker or month." });
      const worker = mapWorkerRow(wRows[0]);
      const b = await readBody(req);
      const paid = !!b.paid;
      const tripRows = await sql`SELECT * FROM trips`;
      const trips = tripRows.map(mapTripRow);
      const deliveredCount = trips.filter((t) => t.status === "delivered" && (t.date || "").slice(0, 7) === month && (t.driverId === workerId || t.helperId === workerId)).length;
      const amount = deliveredCount * (Number(worker.tripRate) || 0);
      const key = workerId + "_" + month;
      const paidOn = paid ? todayISO() : "";
      const rows = await sql`
        INSERT INTO salaries (id, worker_id, month, amount, status, paid_on, updated_at)
        VALUES (${key}, ${workerId}, ${month}, ${amount}, ${paid ? "paid" : "pending"}, ${paidOn}, ${Date.now()})
        ON CONFLICT (id) DO UPDATE SET amount = EXCLUDED.amount, status = EXCLUDED.status, paid_on = EXCLUDED.paid_on, updated_at = EXCLUDED.updated_at
        RETURNING *
      `;
      return sendJSON(res, 200, mapSalaryRow(rows[0]));
    }

    if (method === "PUT" && p === "/api/company") {
      if (!(await requireAdmin(req, res, parsed))) return;
      const b = await readBody(req);
      const name = String(b.name || "").trim() || "Saraswathi Enterprises";
      const coverage = Array.isArray(b.coverage) ? b.coverage.map((x) => String(x).trim()).filter(Boolean) : [];
      const services = Array.isArray(b.services) ? b.services.map((x) => String(x).trim()).filter(Boolean) : [];
      await sql`
        UPDATE company_profile SET name=${name}, tagline=${String(b.tagline || "").trim()}, founder=${String(b.founder || "").trim()},
          founder_role=${String(b.founderRole || "Founder").trim()}, founder_message=${String(b.founderMessage || "").trim()},
          founded=${b.founded ? Number(b.founded) : null}, fleet=${b.fleet ? Number(b.fleet) : null},
          city=${String(b.city || "").trim()}, coverage_json=${JSON.stringify(coverage)}, services_json=${JSON.stringify(services)},
          phone=${String(b.phone || "").trim()}, email=${String(b.email || "").trim()}, address=${String(b.address || "").trim()}, updated_at=${Date.now()}
        WHERE id = 1
      `;
      return sendJSON(res, 200, await getCompany());
    }

    return sendJSON(res, 404, { error: "API endpoint not found." });
  } catch (err) {
    console.error("[Vercel API Error]", err);
    const status = err && err.statusCode ? err.statusCode : 500;
    return sendJSON(res, status, { error: err.message || "Internal server error" });
  }
};
