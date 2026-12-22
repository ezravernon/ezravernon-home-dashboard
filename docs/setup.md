# Setup: Vercel, Spotify, COROS, domain and iPad

## 1. Vercel (done)
- Project `ezravernon-home-dashboard` (Hobby account `ezra20`), deploys every push to `main`.
- **Storage → Neon** database connected (sets `DATABASE_URL`). Migrations run during each build.
- Environment variable `HOUSEHOLD_PASSWORD` (the iPad login). Changing it signs every device out.

## 2. Spotify
1. Go to <https://developer.spotify.com/dashboard> and sign in with the household Spotify account.
2. **Create app**
   - App name: `Home dashboard` (anything)
   - Redirect URIs (add both):
     - `https://dashboard.ezravernon.ca/api/spotify/callback`
     - `https://ezravernon-home-dashboard.vercel.app/api/spotify/callback`
   - Which API/SDKs: **Web API**
   - Save.
3. In the app's **Settings**, copy the **Client ID** and **Client secret**.
4. In Vercel → Settings → Environment Variables add `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`, then redeploy (Deployments → ⋯ → Redeploy).
5. On the dashboard: **Settings → Spotify → Connect Spotify**, and approve.

If Spotify was connected before the full Spotify page existed, open that page → **Playlists** → **Reconnect Spotify** once, to allow playlists and recently played.

The widget shows what's playing on the account and controls the active device (speaker, phone, computer). It doesn't play audio on the iPad. Spotify apps in development mode only work for the app owner's account, which is exactly this use.

## 2b. COROS (fitness)
No keys or developer application needed. The dashboard talks to COROS's official MCP server (`https://mcpus.coros.com/mcp`), which lets any app register itself and sign in with OAuth.
1. Make sure your profile is the **Owner** (Settings → Profiles → edit → Owner). Only the owner can add the Fitness widget.
2. **Settings → Fitness (COROS) → Connect COROS**, sign in with your COROS account and approve.
3. On Home, hold any widget → **Add widget** → **Fitness**.

Data refreshes about every 20 minutes (Settings → Refresh now forces it). Connect on the address you'll use day to day; each address (vercel.app vs dashboard.ezravernon.ca) registers its own COROS client, but the sign-in is shared. If COROS ever moves its server, set `COROS_MCP_URL` in Vercel.

## 2c. Google Calendar
Use Google's **Personal** app type. Its sign-in doesn't run out after 7 days (a "Testing" app's does), and it needs no review by Google. Only the Google account that creates it can connect.
1. On a computer, sign in to the Google account whose calendar you use and open <https://console.cloud.google.com/auth/overview/personal>. Continue with the project it offers.
2. Application type: **Web application**. Add both **Authorized redirect URIs**:
   - `https://dashboard.ezravernon.ca/api/google/callback`
   - `https://ezravernon-home-dashboard.vercel.app/api/google/callback`
3. Accept the terms, continue, and copy the **Client ID** and **Client secret** (the secret is shown only once).
4. In the same project, open <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com> and press **Enable**.
5. In Vercel → Settings → Environment Variables add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then redeploy.
6. On the dashboard: **Settings → Google Calendar → Connect Google**, allow both permissions, check which calendars pair up, and press **Save and sync**.

## 3. Domain: dashboard.ezravernon.ca
1. Vercel → project → **Settings → Domains**: `dashboard.ezravernon.ca` is added (Production), done 2026-12-21.
2. In **Wix → Domains → ezravernon.ca → Manage DNS records → CNAME → Add record**:
   - Host name: `dashboard`
   - Value: `8e6a2714ae7df7eb.vercel-dns-017.com` (as shown in Vercel's Domains page; check there if it ever changes)
3. Save. It usually works within an hour; Vercel adds HTTPS automatically. The main site at ezravernon.ca is not affected.

## 4. iPad (6th gen, iPadOS 17)
1. **Settings → Display & Brightness → Auto-Lock → Never.** Keep it plugged in.
2. **Settings → General → Date & Time → Set Automatically: on.** (The dashboard corrects for BC's 2026 time change on its own even if the iPad's time zone data is old.)
3. In **Safari**, open `https://dashboard.ezravernon.ca` → Share → **Add to Home Screen**.
4. Open it from the Home Screen (full screen, no Safari bars) and sign in with the household password. The Home Screen app keeps its own sign-in, separate from Safari, so sign in there.
5. Add your profiles.
6. **Guided Access** (keeps it locked to the dashboard): Settings → Accessibility → Guided Access → on, set a passcode, and turn **Display Auto-Lock → Never**. Open the dashboard and triple-click the Home button → Start.
   To leave Guided Access: triple-click Home and enter the passcode.
7. Optional: Settings → Display & Brightness → turn off **True Tone** and **Auto-Brightness** if the night dimming looks uneven.

The page refreshes its data on its own (weather every 10 min, calendar every 3 min, Google sync every 2 min, Spotify every 15 s) and reloads itself every night at 3:30 to pick up new versions.
