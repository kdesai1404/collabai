const { Pool } = require("pg");
require("dotenv").config();

// A single shared connection pool. Every query in the app should go through
// this, rather than opening a new client each time — that's what makes
// this "production-shaped" instead of a toy script.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Render's managed Postgres requires SSL in production, but not locally.
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false,
});

pool.on("error", (err) => {
  // A background error on an idle client should not crash the whole server.
  console.error("Unexpected Postgres error on idle client", err);
});

module.exports = pool;
