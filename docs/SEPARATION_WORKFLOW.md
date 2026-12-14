# RSE Booking (`book.rsegnr.in`) vs Studio OS (`os.rsegnr.in`) — Safe Separation Guide

## 1. Safety & Rollback Tag
- Stable pre-separation snapshot is tagged on GitHub as `stable-pre-split-2026-12-14` (`ab0f754`).
- Both domains share one tested core for MongoDB Atlas, `servicesData.ts`, `slotCapacity.ts`, `annualFestivals.ts`, `clientMessages.ts`, and `zohoMail.ts` so prices, holidays, and Same Day Edit capacity never drift out of sync.

## 2. Host-Aware Routing (`src/middleware.ts`)
- **`os.rsegnr.in`**:
  - Root `/` automatically serves the Studio OS (`/os`) without changing the URL.
  - Sends `X-Robots-Tag: noindex, nofollow, noarchive` and `robots.txt` (`Disallow: /`) so search engines never index internal studio views.
  - Redirects `/book` or `/labh-pancham` cleanly to `https://book.rsegnr.in`.
- **`book.rsegnr.in`**:
  - Dedicated purely to public client booking (`/`, `/book`, `/labh-pancham`).
  - Once `os.rsegnr.in` DNS is live, set `NEXT_PUBLIC_OS_SUBDOMAIN_READY=true` on Vercel for `book.rsegnr.in` so any old `/os` link redirects to `https://os.rsegnr.in/`.

## 3. Recommended Change-Isolation Workflow on Vercel
1. **Same Project OR Two Separate Vercel Projects:**
   - Attach `os.rsegnr.in` either to a **second Vercel Project (`rse-os`)** with identical environment variables (`MONGODB_URI`, `ZOHO_PASSWORD`, `STUDIO_AUTH_SECRET`, `GEMINI_API_KEY`) or to your existing Vercel project (`book.rsegnr.in`) under Settings → Domains.
   - Using a **second Vercel Project** (`rse-os`) lets you set a release branch (e.g., `main` for `os.rsegnr.in`, and a stable production branch/promotion for `book.rsegnr.in`) so experimental OS UI changes never risk client bookings.
2. **DNS Setup (Cloudflare / GoDaddy / Domain Registrar for `rsegnr.in`):**
   - Record Type: `CNAME`
   - Name / Host: `os`
   - Value / Target: `cname.vercel-dns.com`

## 4. Electron Mac App (`electron/main.js`)
- Checks in order: `http://localhost:3100/os` → Studio LAN Mac → `https://os.rsegnr.in` → fallback `https://book.rsegnr.in/os` (zero downtime while DNS propagates).
