require("dotenv").config();
const express = require("express");
const cors = require("cors");
const http = require("http");

const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/user");
const boardRoutes = require("./routes/boards");
const listRoutes = require("./routes/lists");
const cardRoutes = require("./routes/cards");
const { initSockets } = require("./sockets");

const app = express();

// CORS: only allow the configured frontend origin(s), not "*", since
// requests carry a JWT — an open CORS policy here would let any site
// read authenticated responses on a user's behalf.
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim());

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});

// The Socket.IO server needs the underlying http.Server (not just the Express
// app) so it can hijack the upgrade handshake for WebSocket connections.
const httpServer = http.createServer(app);
const io = initSockets(httpServer, allowedOrigins);
// Route handlers reach the socket server via req.app.get("io") — keeps
// server.js as the only place that wires sockets up, while routes just
// broadcast after a successful mutation.
app.set("io", io);

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/boards", boardRoutes);
app.use("/api/lists", listRoutes);
app.use("/api/cards", cardRoutes);

// 404 fallback
app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Central error handler — catches anything thrown/rejected that a route
// didn't handle itself, so the server never crashes silently on a bad request.
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => {
  console.log(`CollabAI backend (HTTP + WebSocket) listening on port ${PORT}`);
});
