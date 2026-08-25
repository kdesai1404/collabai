// Phase 3.5 migration: team boards. Adds a membership layer in front of the
// Phase 2 single-owner boards table. `boards.user_id` is kept as-is and now
// means "owner" (renaming it would touch every existing query for no real
// gain) — the new board_members table is the actual source of truth for
// "who can access this board", including the owner themselves.
const pool = require("./db");

const CREATE_BOARD_MEMBERS_TABLE = `
CREATE TABLE IF NOT EXISTS board_members (
  id          SERIAL PRIMARY KEY,
  board_id    INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        VARCHAR(20) NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (board_id, user_id)
);
`;

const CREATE_INDEXES = `
CREATE INDEX IF NOT EXISTS idx_board_members_board_id ON board_members(board_id);
CREATE INDEX IF NOT EXISTS idx_board_members_user_id ON board_members(user_id);
`;

// Every existing board's owner becomes an 'owner' row in board_members.
// ON CONFLICT DO NOTHING makes this migration safe to re-run.
const BACKFILL_OWNERS = `
INSERT INTO board_members (board_id, user_id, role)
SELECT id, user_id, 'owner' FROM boards
ON CONFLICT (board_id, user_id) DO NOTHING;
`;

async function migrate() {
  try {
    console.log("Running migration: create board_members table...");
    await pool.query(CREATE_BOARD_MEMBERS_TABLE);
    await pool.query(CREATE_INDEXES);
    console.log("Backfilling existing board owners as members...");
    await pool.query(BACKFILL_OWNERS);
    console.log("Done. 'board_members' is ready and existing owners are backfilled.");
  } catch (err) {
    console.error("Migration failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
