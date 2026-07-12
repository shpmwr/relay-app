# Relay

Relay is a real-time messaging platform — the core of a WhatsApp-style product,
built as a genuine, runnable foundation rather than a mockup. This is **Phase 1**
of a larger buildout; see "What's included" and "What's next" below for exactly
what's real today versus what's planned.

## What's included (fully working today)

- Auth with **username, email, or phone number** (your choice) + password, JWT sessions
- 1:1 direct messages and named group chats
- Real-time delivery over WebSockets (new messages, typing indicators, read receipts, presence)
- Message history with pagination, **date dividers** ("Today"/"Yesterday"/full date) and a
  full date+time tooltip on every message timestamp
- Image and file sharing (upload endpoint + inline preview/download)
- User search to start new conversations
- User profile editing: display name, status text, profile photo upload
- Privacy settings: hide last-seen/online status, toggle read receipts (mutual, like WhatsApp),
  toggle the in-app notification sound
- **Per-chat options menu** (⋮ in the chat header): mute notifications, clear chat history
  (only for you), delete the conversation (reappears if a new message arrives, like WhatsApp),
  and — for 1:1 chats — block/unblock the contact (a blocked user's messages are rejected
  server-side, not just hidden client-side)
- **Find contacts by phone number**: after your explicit action, look up which phone numbers
  belong to registered Relay users and start a chat with them directly. On Chrome for Android,
  this can use the device's native contact picker (per-contact consent, no bulk background sync —
  see the note below on why); everywhere else, a manual phone-number lookup works the same way.
- The "New" button in the sidebar is split into clear, explicit tabs: **New chat**, **New group**,
  **Find contacts** — instead of one ambiguous flow.
- Group management: rename group, change group photo, add/remove members (admins only), leave group
- **Message text is encrypted at rest** in the database (see the encryption note below for exactly
  what this does and doesn't cover)
- **Reply-to / quote a message**, and **delete your own messages** (shown as "This message was
  deleted" to everyone, in real time)
- **Emoji picker** in the message composer
- **Hebrew/English language switcher** with full right-to-left layout support (Settings → Language)
- **Works from other devices on your network** out of the box — the frontend auto-detects the
  right backend address instead of being hardcoded to `localhost` (see the remote access note below)
- **1:1 voice calling over WebRTC** — real peer-to-peer audio, signaled through the same WebSocket
  connection already used for messaging. No telephony infrastructure needed, exactly as you asked;
  see the "About voice calling" note below for the one real limitation (no TURN server).
- Dark, purpose-built UI ("Relay" visual identity: indigo signal accent, teal presence
  accent, Space Grotesk/Inter/JetBrains Mono type system)
- Dockerized Postgres + backend + frontend, or run everything natively
- Ready-to-use deployment config for Netlify (frontend) + Render (backend + free Postgres) — see
  "Deploying for free" below

A note on privacy: only the participants of a chat can ever read it — that's enforced by the
server on every request, and was true from the very first version of this app. **True end-to-end
encryption** (where even the server operator can't read message content) is a separate, larger
cryptography project — key exchange, per-device key management — and isn't included here.

Phone-number auth here means you can register/log in with a phone number instead of email,
using the same password-based flow. It does **not** include real SMS one-time-code verification —
that requires a paid third-party SMS provider (e.g. Twilio) with its own account and API keys.

A note on contacts: no ordinary web browser can silently read your phone's entire address book —
that's a deliberate security boundary in every browser, not a limitation specific to this app
(WhatsApp Web itself doesn't sync your contacts either; only the native mobile app does, paired
by QR code). The contact picker used here (Chrome on Android) requires an explicit, per-use user
gesture and shows you exactly which contacts you're sharing; the manual phone-number lookup works
identically everywhere else.

### What "encrypted" means here

Message text is encrypted before it's written to Postgres, using a symmetric key the server
holds (`ENCRYPTION_KEY`). If someone got a raw copy of the database, they would not see plaintext
message content. **This is not end-to-end encryption** — the server itself holds the key and can
decrypt every message, which is necessary for this architecture to serve messages back to you at
all. True end-to-end encryption, where even the server operator can't read messages, needs
per-conversation key exchange and client-side encryption/decryption — a separate, larger project.
Uploaded media files (images/documents) are not encrypted by this layer, only message text.

### Talking to Relay from another device ("remote" access)

The frontend now auto-detects the backend address from whatever host you used to load the page,
instead of being hardcoded to `localhost`. That means:
- **Same WiFi/LAN**: open `http://<your-computer's-LAN-IP>:5173` from your phone or another
  computer on the same network, and it will just work — no config changes needed.
- **Over the real internet**: you additionally need the machine running Docker to be reachable
  from outside (a public IP or port-forwarding) and, for production use, a real domain name with
  HTTPS/WSS (e.g. via a reverse proxy like Caddy or nginx with a free Let's Encrypt certificate) —
  browsers increasingly block mixed HTTP/WS content and some browser APIs (like the contact
  picker) require a secure context. That reverse-proxy/TLS setup isn't included in this project;
  say the word if you'd like it added as the next piece.

### About voice calling

The call button (📞, on 1:1 chats) opens a real WebRTC audio call - your browser talks directly
to the other person's browser once connected; audio never passes through the server, only the
initial handshake (offer/answer/network-candidate exchange) does, over the existing WebSocket.
This works without any special server infrastructure for most home/office networks, using a free
public STUN server to help each side discover a reachable address. The one real limitation: a small
fraction of networks (symmetric NATs, some corporate firewalls) can't connect with STUN alone and
need a TURN relay server, which isn't included here - if a call reliably fails to connect for a
specific pair of networks, that's the likely cause, and adding a TURN server (e.g. via Coturn or a
hosted provider) would fix it. Calling is currently 1:1 only, audio only (no group calls, no video) -
both are extensions of the same mechanism and could be added later.

## Deploying for free

**Netlify only serves static files - it cannot run the Python backend, Postgres, or the WebSocket
server.** So this app needs two hosts: Netlify for the frontend, and something that runs a real
backend process for the API. This project includes ready-to-use config for **Render**, which has
a free tier that supports exactly that (Docker web services + a free Postgres database).

### 1. Backend + database on Render

1. Push this repo to your own GitHub repository.
2. In the Render dashboard: **New +** → **Blueprint**, and point it at your repo. Render reads
   `render.yaml` at the repo root and provisions both the web service and the Postgres database
   automatically, wiring `DATABASE_URL` between them for you.
3. Once deployed, open the `relay-backend` service → **Environment**, and set `ENCRYPTION_KEY`
   yourself (Render can't safely auto-generate this one because it must stay stable - see
   `backend/.env.example` for the one-line command to generate a real key). This is the only
   required manual step.
4. Note the backend's public URL, e.g. `https://relay-backend-xxxx.onrender.com`.

### 2. Frontend on Netlify

1. In Netlify: **Add new site** → **Import an existing project**, point it at the same repo.
   `netlify.toml` at the repo root already tells Netlify to build from the `frontend/` folder.
2. Before (or after) the first deploy, go to **Site configuration → Environment variables** and add:
   ```
   VITE_API_URL = https://relay-backend-xxxx.onrender.com
   ```
   (your actual Render URL from step 1.4). Redeploy if you added this after the first build.
3. Note your Netlify site's URL, e.g. `https://relay-yourname.netlify.app`.

### 3. Lock down CORS (recommended for anything beyond a quick test)

Back on Render, set the backend's `CORS_ORIGINS` environment variable to your real Netlify URL
instead of `"*"`:
```
CORS_ORIGINS = https://relay-yourname.netlify.app
```

### Free-tier realities worth knowing

- Render's free web services spin down after inactivity and take ~30-60 seconds to wake up on
  the next request - the first message after a quiet period will feel slow, that's expected.
- Render's free Postgres plan has its own retention/expiry terms that change over time - check
  Render's current pricing page before relying on it for anything you can't afford to lose.
- Uploaded media (images/files) on Render's free plan won't survive a redeploy (no persistent
  disk on that tier) - fine for testing, not for production use as-is.
- None of this affects the Docker Compose setup - that remains the most reliable way to run
  everything with real persistence, on your own machine or any VPS you control.

## What's next (not in this build — see the note in the chat that shipped this)

Video calling, group calling, a TURN server (for the small fraction of networks where STUN
alone isn't enough), stories, AI live translation, scraping/analytics, secure vaults, true
end-to-end encryption, real SMS verification, and public group/channel discovery are substantial
features each, and are intentionally left out of this pass so that everything included above is
complete and functional rather than stubbed. (1:1 voice calling and phone-number contact lookup
*are* included now - see above.) Ask to build any of these next and they'll be added as complete,
working slices on top of this foundation.

---

## Project layout

```
relay-app/
├── backend/            FastAPI + PostgreSQL + WebSockets
│   ├── app/
│   │   ├── api/routes/ auth.py, users.py, chats.py, media.py
│   │   ├── core/       config.py, security.py
│   │   ├── db/         database.py
│   │   ├── models/     user.py, chat.py, message.py
│   │   ├── schemas/    Pydantic request/response models
│   │   ├── ws/         manager.py, router.py (WebSocket endpoint)
│   │   └── main.py
│   ├── alembic/        migration scaffolding (create_all runs automatically for dev)
│   ├── requirements.txt
│   ├── Dockerfile
│   └── .env.example
├── frontend/            React (Vite)
│   ├── src/
│   │   ├── api/client.js       REST client
│   │   ├── context/            Auth + WebSocket React contexts
│   │   ├── pages/               Login, Register, ChatApp
│   │   ├── components/          Sidebar, ChatWindow, MessageBubble, NewChatModal
│   │   └── styles/               Design tokens + component styles
│   ├── package.json
│   ├── Dockerfile
│   └── .env.example
├── docker-compose.yml
└── .gitignore
```

## Quick start with Docker (recommended)

Requires Docker and Docker Compose.

```bash
cd relay-app
docker compose up --build
```

This starts Postgres on `5432`, the API on `http://localhost:8000`, and the web
app on `http://localhost:5173`. Open the web app, register two different users
(e.g. in two browser windows/incognito tabs), and message between them in real time.

## Running natively (without Docker)

### 1. Database

Install PostgreSQL locally, then create a database and user matching your `.env`
(or just point `DATABASE_URL` at any Postgres instance you already have):

```bash
createuser relay --pwprompt
createdb relay_db -O relay
```

### 2. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env              # edit DATABASE_URL / JWT_SECRET_KEY if needed
uvicorn app.main:app --reload --port 8000
```

The API is now at `http://localhost:8000`. Tables are created automatically on
first startup. Interactive API docs: `http://localhost:8000/docs`.

### 3. Frontend

```bash
cd frontend
cp .env.example .env               # adjust VITE_API_URL if your backend isn't local
npm install
npm run dev
```

Open `http://localhost:5173`.

## Trying it out

1. Register two accounts (e.g. `alice` / `bob`) in two browser sessions.
2. From one account, click **+** in the sidebar, search for the other username,
   and start a chat.
3. Send text, images, and files — messages, typing indicators, and read receipts
   appear instantly on both sides.
4. Select 2+ people when starting a chat to create a named group.

## Notes on production-readiness

- Change `JWT_SECRET_KEY` to a long random value before deploying.
- The WebSocket connection manager is in-process; for multi-instance horizontal
  scaling, back it with Redis pub/sub so instances can fan out events to sockets
  held by other instances.
- Media is stored on local disk under `backend/media/`; swap in S3/GCS for
  production by changing the upload/serving logic in `app/api/routes/media.py`.
- Alembic is scaffolded (`backend/alembic/`) for schema migrations going forward;
  the app currently also auto-creates tables on startup for convenience in dev.
