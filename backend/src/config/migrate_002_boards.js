// Phase 2 migration: kanban core — boards, lists, cards.
// Boards belong directly to a user for now (single-user boards). Phase 3
// (real-time multi-user collab) is expected to add a workspace/membership
// layer in front of this — deliberately not building that ahead of need.
const pool = require("./db");

const CREATE_BOARDS_TABLE = `
CREATE TABLE IF NOT EXISTS boards (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(200) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

const CREATE_LISTS_TABLE = `
CREATE TABLE IF NOT EXISTS lists (
  id          SERIAL PRIMARY KEY,
  board_id    INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  name        VARCHAR(200) NOT NULL,
  position    DOUBLE PRECISION NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

const CREATE_CARDS_TABLE = `
CREATE TABLE IF NOT EXISTS cards (
  id          SERIAL PRIMARY KEY,
  list_id     INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  title       VARCHAR(300) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  position    DOUBLE PRECISION NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

// Position columns use fractional ordering (like Trello/Linear): moving an
// item just needs a value between its new neighbors, so drag-and-drop reorder
// never has to rewrite every sibling row's position.
const CREATE_INDEXES = `
CREATE INDEX IF NOT EXISTS idx_boards_user_id ON boards(user_id);
CREATE INDEX IF NOT EXISTS idx_lists_board_id ON lists(board_id);
CREATE INDEX IF NOT EXISTS idx_cards_list_id ON cards(list_id);
`;

async function migrate() {
  try {
    console.log("Running migration: create boards/lists/cards tables...");
    await pool.query(CREATE_BOARDS_TABLE);
    await pool.query(CREATE_LISTS_TABLE);
    await pool.query(CREATE_CARDS_TABLE);
    await pool.query(CREATE_INDEXES);
    console.log("Done. 'boards', 'lists', 'cards' tables are ready.");
  } catch (err) {
    console.error("Migration failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
