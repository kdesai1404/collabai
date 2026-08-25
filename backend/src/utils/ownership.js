// Every board/list/card route needs to prove the requesting user has access
// to the resource before touching it. "Access" used to mean "owns the
// board" (Phase 2/3); as of Phase 3.5 it means "is a member of the board"
// (owner or invited teammate) — these helpers do that check via a JOIN to
// board_members and return the row (or null) in one query, plus the
// caller's role on the board so route handlers can gate owner-only actions
// (delete board, remove another member) without a second query.
const pool = require("../config/db");

// Board + the requesting user's membership role on it ('owner' | 'member'),
// or null if they're not a member at all (including boards that don't exist).
async function findMemberBoard(boardId, userId) {
  const result = await pool.query(
    `SELECT boards.id, boards.user_id, boards.name, boards.created_at,
            board_members.role AS viewer_role
     FROM boards
     JOIN board_members ON board_members.board_id = boards.id
     WHERE boards.id = $1 AND board_members.user_id = $2`,
    [boardId, userId]
  );
  return result.rows[0] || null;
}

async function findMemberList(listId, userId) {
  const result = await pool.query(
    `SELECT lists.id, lists.board_id, lists.name, lists.position, lists.created_at,
            board_members.role AS viewer_role
     FROM lists
     JOIN boards ON boards.id = lists.board_id
     JOIN board_members ON board_members.board_id = boards.id
     WHERE lists.id = $1 AND board_members.user_id = $2`,
    [listId, userId]
  );
  return result.rows[0] || null;
}

async function findMemberCard(cardId, userId) {
  const result = await pool.query(
    `SELECT cards.id, cards.list_id, cards.title, cards.description, cards.position, cards.created_at,
            boards.id AS board_id, board_members.role AS viewer_role
     FROM cards
     JOIN lists ON lists.id = cards.list_id
     JOIN boards ON boards.id = lists.board_id
     JOIN board_members ON board_members.board_id = boards.id
     WHERE cards.id = $1 AND board_members.user_id = $2`,
    [cardId, userId]
  );
  return result.rows[0] || null;
}

// True if userId is a member (owner or invited) of boardId. Used by the
// socket layer, where we only need a yes/no rather than the board row.
async function isBoardMember(boardId, userId) {
  const result = await pool.query(
    "SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2",
    [boardId, userId]
  );
  return result.rows.length > 0;
}

module.exports = { findMemberBoard, findMemberList, findMemberCard, isBoardMember };
