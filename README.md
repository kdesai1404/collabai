# CollabAI

A real-time collaborative kanban board. Sign up, create boards, invite teammates by email, and see each other's changes live.

## Status

- **Phase 1** — auth (signup/login, JWT)
- **Phase 2** — kanban board CRUD (boards, lists, cards)
- **Phase 3** — WebSocket live sync (originally same-account only)
- **Phase 3.5** — team boards: board membership (owner + invited members), invite by email, role-gated actions, and real cross-account realtime sync and presence, including a live "removed from board" kick

## Project structure

```
backend/    Node/Express API + Postgres + Socket.IO
frontend/   React (Vite) client
```

## Local setup

### 1. Database

You need a Postgres instance (local, or a free hosted one like Supabase/Neon).

### 2. Backend

```bash
cd backend
cp .env.example .env   # fill in DATABASE_URL, JWT_SECRET, CLIENT_ORIGIN
npm install
npm run db:migrate
npm start               # or: node src/server.js
```

Runs on `http://localhost:5000` by default.

### 3. Frontend

```bash
cd frontend
cp .env.example .env   # point VITE_API_URL / VITE_SOCKET_URL at your backend
npm install
npm run dev
```

Runs on `http://localhost:5173` by default.

## Deploying

Backend and frontend deploy as separate services (e.g. Render web service + Render static site / Vercel). Set the same env vars from each `.env.example` in your host's dashboard rather than committing a `.env` file. See `.env.example` in each folder for the full list.

## Testing team boards locally

Sign up two different accounts in two browser windows (or one normal + one incognito), create a board with the first account, invite the second account's email via the Share panel, and confirm changes sync live between the two.
