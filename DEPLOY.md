# Saraswathi Enterprises — Cloud Deployment Guide

This project runs on **Node.js (>=22.5 / Node 24) + built-in SQLite** with zero external npm dependencies.

## Option 1: Deploy to Render (Recommended — Persistent SQLite)
1. Push this folder to a **GitHub** repository (`.gitignore` automatically excludes local database files, `node_modules`, and `.apk` builds).
2. In **Render Dashboard** (`https://dashboard.render.com`):
   - Click **New + → Blueprint** (or **Web Service** using the included `Dockerfile`).
   - Connect your GitHub repository — `render.yaml` automatically configures:
     - Docker runtime (`server.js` on `0.0.0.0:3000`)
     - Health check at `/api/health`
     - Persistent Disk at `/var/data` (`DATA_DIR=/var/data`) so your SQLite database never resets on redeploys.
3. Once deployed, you will get a live HTTPS URL such as:
   - `https://saraswathi-freight-desk.onrender.com`
   - **Customer Tracking Link:** `https://saraswathi-freight-desk.onrender.com/`
   - **Private Admin Link:** `https://saraswathi-freight-desk.onrender.com/admin`

## Option 2: Deploy to Railway / Fly.io / VPS
- **Railway:** Create a service from your GitHub repo (`Dockerfile`), attach a **Volume** mounted at `/var/data`, and set `DATA_DIR=/var/data`.
- **Linux VPS:**
  ```bash
  DATA_DIR=/var/data PORT=3000 node --no-warnings server.js
  ```

## Connecting Your Android APKs to Your Deployed URL
- **Owner App (`Saraswathi-Freight-Desk.apk`):** On the Sign In screen, enter your deployed `https://...` URL in **Server URL**, tap **Test**, and sign in.
- **Customer App (`Saraswathi-Track.apk`):** Tap **Server** in the top-right corner, enter your deployed `https://...` URL, and tap **Save & Reconnect**.
- *(Optional)* To hardcode your deployed URL into freshly built APKs so customers never need to enter a server URL, set `DEFAULT_SERVER_URL` in `public/app.js` and rebuild `mobile-apk` & `customer-apk`.
