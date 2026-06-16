# Webstudio → Cloudflare Pages Deploy Tool

A self-hosted web app that lets you export your Webstudio site and deploy it to Cloudflare Pages in one click — from any device, any browser.

---

## How It Works

The tool runs a three-step pipeline on the server when you click **Export & Deploy**:

```
1. webstudio sync        — pulls the latest project data from Webstudio Cloud
2. webstudio build       — compiles it into a static site (HTML, CSS, JS, assets)
3. wrangler pages deploy — uploads the output to your Cloudflare Pages project
```

Live logs stream to your browser in real time via Server-Sent Events. When the deployment finishes, the live Cloudflare Pages URL appears on screen.

### Architecture

```
Browser (any device)
        │  HTTPS
        ▼
   Next.js Server (your VPS)
   ├── /login        — password-protected entry point
   ├── /             — dashboard with deploy button + log viewer
   └── /api/deploy   — SSE stream: spawns CLI tools, pipes output line-by-line
        │
        ├── webstudio CLI  →  Webstudio Cloud (sync project data)
        └── wrangler CLI   →  Cloudflare Pages (upload & deploy)
```

---

## Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Framework | Next.js 16 (App Router, TypeScript) | Full-stack — UI and API in one repo |
| Styling | Tailwind CSS | Utility-first styling |
| Auth | iron-session + password | Single-user cookie session, no database |
| Log streaming | Server-Sent Events (SSE) | Real-time log output from server to browser |
| Process runner | Node.js `child_process.spawn` | Executes CLI tools, streams stdout/stderr |
| Webstudio export | `@webstudio-is/cli` | Syncs and builds the static site |
| Cloudflare deploy | `wrangler` | Deploys the built output to Cloudflare Pages |
| VPS process manager | PM2 | Keeps the server running across restarts |
| Reverse proxy | nginx | TLS termination, forwards traffic to port 3000 |

---

## Prerequisites

Before you start, make sure you have:

- A **VPS or server** with Node.js 18+ installed
- A **Webstudio Cloud** account with a project
- A **Cloudflare** account with a Pages project already created
- A domain name pointed at your VPS (for HTTPS access from any device)
- `npm`, `pm2`, and `nginx` available on the server

---

## One-Time Setup

### 1. Clone and install

```bash
git clone <your-repo-url> deploy-tool
cd deploy-tool
npm install
```

### 2. Install CLI tools globally

These tools are invoked by the server at runtime:

```bash
npm install -g @webstudio-is/cli wrangler
```

### 3. Configure environment variables

Copy the example file and fill in your values:

```bash
cp .env.example .env.local
nano .env.local
```

| Variable | Description |
|---|---|
| `DEPLOY_PASSWORD` | Password you'll use to log into the web UI |
| `SESSION_SECRET` | Random 32+ character string for signing cookies. Generate with: `openssl rand -base64 32` |
| `WS_PROJECT_DIR` | Absolute path to a directory on the server where the Webstudio project will be stored (e.g. `/home/user/ws-project`) |
| `CF_API_TOKEN` | Cloudflare API token with **Cloudflare Pages — Edit** permission |
| `CF_ACCOUNT_ID` | Your Cloudflare account ID (found in the dashboard sidebar) |
| `CF_PROJECT_NAME` | The exact name of your existing Cloudflare Pages project |

**To create a Cloudflare API token:**
1. Go to [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens)
2. Click **Create Token**
3. Use the **Edit Cloudflare Pages** template
4. Copy the token into `.env.local`

### 4. Link your Webstudio project

Run the setup script once. It creates the project directory and links your Webstudio project using a share link:

```bash
chmod +x setup.sh
WS_PROJECT_DIR=/home/user/ws-project ./setup.sh
```

When prompted, paste your **Webstudio share link**. The share link must have **Build** permission or higher.

**To get your Webstudio share link:**
1. Open your project in Webstudio
2. Click **Share** in the top bar
3. Set permission to **Build** (or Admin)
4. Copy the link

After this step, a `.webstudio/` config folder will be created inside `WS_PROJECT_DIR`. This directory must persist on the server (do not use `/tmp`).

### 5. Authenticate Wrangler with Cloudflare

```bash
wrangler login
```

This opens a browser window. Log in with your Cloudflare account. Credentials are saved to `~/.wrangler/config.toml`.

### 6. Build the app

```bash
npm run build
```

### 7. Start with PM2

```bash
pm2 start npm --name "deploy-tool" -- start
pm2 save        # persist across server reboots
pm2 startup     # generate startup script (follow the printed instructions)
```

The app will now be running on **port 3000**.

### 8. Configure nginx

Create a new nginx site config:

```bash
nano /etc/nginx/sites-available/deploy-tool
```

Paste the following (replace `yourdomain.com`):

```nginx
server {
    listen 80;
    server_name yourdomain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name yourdomain.com;

    ssl_certificate     /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    # Required: disable nginx buffering so SSE log lines arrive in real time
    proxy_buffering off;
    proxy_cache off;

    location / {
        proxy_pass         http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade $http_upgrade;
        proxy_set_header   Connection 'upgrade';
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_read_timeout 300s;   # allow up to 5 min for long builds
    }
}
```

Enable the site and reload nginx:

```bash
ln -s /etc/nginx/sites-available/deploy-tool /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

**Get a free TLS certificate with Certbot:**

```bash
apt install certbot python3-certbot-nginx
certbot --nginx -d yourdomain.com
```

---

## Updating the App

When you make code changes:

```bash
git pull
npm install
npm run build
pm2 restart deploy-tool
```

---

## Daily Usage

1. Open `https://yourdomain.com` from any browser or device
2. Enter your password
3. Click **Export & Deploy**
4. Watch the live log output as it syncs, builds, and deploys
5. The Cloudflare Pages URL appears when complete — click to verify the live site

A full pipeline typically takes **60–90 seconds**.

---

## Project Structure

```
├── src/
│   ├── proxy.ts                    # Auth layer — redirects unauthenticated requests to /login
│   ├── lib/
│   │   ├── session.ts              # iron-session cookie configuration
│   │   └── pipeline.ts             # Async generator: runs the 3-step deploy pipeline
│   └── app/
│       ├── layout.tsx              # Root HTML shell
│       ├── page.tsx                # Dashboard — deploy button and live log terminal
│       ├── globals.css             # Tailwind imports
│       ├── login/
│       │   └── page.tsx            # Password login form
│       └── api/
│           ├── login/route.ts      # POST — validates password, sets session cookie
│           ├── logout/route.ts     # POST — clears session cookie
│           └── deploy/route.ts     # GET — SSE endpoint, streams pipeline logs
├── .env.example                    # Environment variable template
├── setup.sh                        # One-time Webstudio project link script
├── next.config.ts
├── tailwind.config.ts
├── tsconfig.json
└── package.json
```

---

## Troubleshooting

**"webstudio: command not found" in logs**
The Webstudio CLI is not installed globally on the server. Run: `npm install -g @webstudio-is/cli`

**"wrangler: command not found" in logs**
The Wrangler CLI is not installed globally. Run: `npm install -g wrangler`

**Log stream stops immediately with a connection error**
Check that `proxy_buffering off` is set in your nginx config. Without it, SSE responses are buffered and the browser never receives log lines.

**Build succeeds but deploy fails with "authentication error"**
Re-run `wrangler login` on the server. Your Cloudflare session may have expired.

**"Project not found" error from wrangler**
Verify that `CF_PROJECT_NAME` in `.env.local` exactly matches the name of your Cloudflare Pages project (case-sensitive).

**Webstudio sync fails**
Your Webstudio share link may have expired or the permission level was changed. Re-run `setup.sh` with a fresh share link.

**Session cookie not persisting (logged out on every request)**
`SESSION_SECRET` must be at least 32 characters. Generate a new one: `openssl rand -base64 32`
