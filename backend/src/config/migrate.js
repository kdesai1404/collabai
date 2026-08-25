// Simple one-shot migration runner for Phase 1: just the users table.
// Later phases add workspaces, memberships, boards, etc. as separate
// migration files (migrate_002_workspaces.js and so on) so history is
// traceable — don't just keep editing this one file forever.
const pool = require("./db");

const CREATE_USERS_TABLE = `
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

async function migrate() {
  try {
    console.log("Running migration: create users table...");
    await pool.query(CREATE_USERS_TABLE);
    console.log("Done. 'users' table is ready.");
  } catch (err) {
    console.error("Migration failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
