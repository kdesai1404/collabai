const express = require("express");
const { body, validationResult } = require("express-validator");
const pool = require("../config/db");
const requireAuth = require("../middleware/requireAuth");
const { findMemberBoard } = require("../utils/ownership");
const { nextAppendPosition } = require("../utils/position");
const { broadcastToBoard, kickFromBoard } = require("../sockets");

const router = express.Router();

router.use(requireAuth);

// GET /api/boards — list every board the logged-in user can see, whether
// they own it or were invited onto it (no nested data; used for a board
// switcher, not the kanban view itself).
router.get("/", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT boards.id, boards.name, boards.created_at, board_members.role AS viewer_role
       FROM boards
       JOIN board_members ON board_members.board_id = boards.id
       WHERE board_members.user_id = $1
       ORDER BY boards.created_at ASC`,
      [req.user.userId]
    );
    res.json({ boards: result.rows });
  } catch (err) {
    console.error("List boards error:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// POST /api/boards — create a board. The creator becomes both the board's
// owner (boards.user_id) and its first member (board_members row), in one
// transaction so we never end up with a board that has no owner-member row.
router.post(
  "/",
  [body("name").trim().notEmpty().withMessage("Board name is required")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const boardResult = await client.query(
        `INSERT INTO boards (user_id, name) VALUES ($1, $2)
         RETURNING id, name, created_at`,
        [req.user.userId, req.body.name]
      );
      const board = boardResult.rows[0];

      await client.query(
        `INSERT INTO board_members (board_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [board.id, req.user.userId]
      );

      await client.query("COMMIT");
      res.status(201).json({ board: { ...board, viewer_role: "owner" } });
    } catch (err) {
      await client.query("ROLLBACK");
      console.error("Create board error:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    } finally {
      client.release();
    }
  }
);

// GET /api/boards/:boardId — the full kanban view: board + its lists,
// each with its cards, all pre-ordered by position so the frontend can
// render directly without re-sorting. Also includes the member list so
// the Share panel doesn't need a second round trip.
router.get("/:boardId", async (req, res) => {
  try {
    const board = await findMemberBoard(req.params.boardId, req.user.userId);
    if (!board) return res.status(404).json({ error: "Board not found" });

    const listsResult = await pool.query(
      "SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position ASC, id ASC",
      [board.id]
    );

    const cardsResult = await pool.query(
      `SELECT cards.id, cards.list_id, cards.title, cards.description, cards.position
       FROM cards
       JOIN lists ON lists.id = cards.list_id
       WHERE lists.board_id = $1
       ORDER BY cards.position ASC, cards.id ASC`,
      [board.id]
    );

    const membersResult = await pool.query(
      `SELECT users.id, users.name, users.email, board_members.role
       FROM board_members
       JOIN users ON users.id = board_members.user_id
       WHERE board_members.board_id = $1
       ORDER BY board_members.role ASC, users.name ASC`,
      [board.id]
    );

    const cardsByList = {};
    for (const card of cardsResult.rows) {
      if (!cardsByList[card.list_id]) cardsByList[card.list_id] = [];
      cardsByList[card.list_id].push(card);
    }

    const lists = listsResult.rows.map((list) => ({
      ...list,
      cards: cardsByList[list.id] || [],
    }));

    res.json({ board: { ...board, lists, members: membersResult.rows } });
  } catch (err) {
    console.error("Get board error:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// PATCH /api/boards/:boardId — rename. Any member can rename (same as any
// member being able to edit lists/cards); only delete and membership
// management are owner-gated.
router.patch(
  "/:boardId",
  [body("name").trim().notEmpty().withMessage("Board name is required")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const board = await findMemberBoard(req.params.boardId, req.user.userId);
      if (!board) return res.status(404).json({ error: "Board not found" });

      const result = await pool.query(
        "UPDATE boards SET name = $1 WHERE id = $2 RETURNING id, name, created_at",
        [req.body.name, board.id]
      );

      const updatedBoard = result.rows[0];
      broadcastToBoard(
        req.app.get("io"),
        board.id,
        "board:updated",
        { board: updatedBoard },
        req.headers["x-socket-id"]
      );

      res.json({ board: updatedBoard });
    } catch (err) {
      console.error("Update board error:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  }
);

// DELETE /api/boards/:boardId — owner only. Cascades to lists/cards/members
// via FK.
router.delete("/:boardId", async (req, res) => {
  try {
    const board = await findMemberBoard(req.params.boardId, req.user.userId);
    if (!board) return res.status(404).json({ error: "Board not found" });
    if (board.viewer_role !== "owner") {
      return res.status(403).json({ error: "Only the board owner can delete it" });
    }

    await pool.query("DELETE FROM boards WHERE id = $1", [board.id]);

    // Notify anyone still viewing this board that it's gone, rather than
    // leaving their tab pointed at a board that now 404s on every request.
    broadcastToBoard(
      req.app.get("io"),
      board.id,
      "board:deleted",
      { boardId: board.id },
      req.headers["x-socket-id"]
    );

    res.status(204).send();
  } catch (err) {
    console.error("Delete board error:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// GET /api/boards/:boardId/members — list current members (used by the
// Share panel; also returned inline on GET /:boardId, but kept as its own
// route so the panel can refresh without re-fetching the whole board).
router.get("/:boardId/members", async (req, res) => {
  try {
    const board = await findMemberBoard(req.params.boardId, req.user.userId);
    if (!board) return res.status(404).json({ error: "Board not found" });

    const membersResult = await pool.query(
      `SELECT users.id, users.name, users.email, board_members.role
       FROM board_members
       JOIN users ON users.id = board_members.user_id
       WHERE board_members.board_id = $1
       ORDER BY board_members.role ASC, users.name ASC`,
      [board.id]
    );

    res.json({ members: membersResult.rows });
  } catch (err) {
    console.error("List members error:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// POST /api/boards/:boardId/members — invite an existing account by email.
// Owner only. No email-sending infra in this scope: the invite either
// succeeds immediately (the account exists, they're added as a member) or
// fails with a clear error (no such account / already a member).
router.post(
  "/:boardId/members",
  [body("email").isEmail().withMessage("Valid email is required").normalizeEmail()],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const board = await findMemberBoard(req.params.boardId, req.user.userId);
      if (!board) return res.status(404).json({ error: "Board not found" });
      if (board.viewer_role !== "owner") {
        return res.status(403).json({ error: "Only the board owner can invite members" });
      }

      const userResult = await pool.query(
        "SELECT id, name, email FROM users WHERE email = $1",
        [req.body.email]
      );
      const invitee = userResult.rows[0];
      if (!invitee) {
        return res.status(404).json({ error: "No CollabAI account found with that email" });
      }

      const existingMember = await pool.query(
        "SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2",
        [board.id, invitee.id]
      );
      if (existingMember.rows.length > 0) {
        return res.status(409).json({ error: "This person is already a member of the board" });
      }

      const memberResult = await pool.query(
        `INSERT INTO board_members (board_id, user_id, role) VALUES ($1, $2, 'member')
         RETURNING role`,
        [board.id, invitee.id]
      );

      const newMember = {
        id: invitee.id,
        name: invitee.name,
        email: invitee.email,
        role: memberResult.rows[0].role,
      };

      // Let everyone currently viewing the board know a new member joined,
      // so an open Share panel updates live without a manual refresh.
      broadcastToBoard(req.app.get("io"), board.id, "member:added", { member: newMember });

      res.status(201).json({ member: newMember });
    } catch (err) {
      console.error("Invite member error:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  }
);

// DELETE /api/boards/:boardId/members/:userId — remove a member.
// - The owner can remove any other member (not themselves — they'd have to
//   delete the board instead, since a board can't be ownerless).
// - Any member can remove themselves (i.e. "leave").
// Whoever gets removed is kicked out of the live view immediately if
// they're currently connected, rather than finding out on their next
// request when everything starts 404ing.
router.delete("/:boardId/members/:userId", async (req, res) => {
  try {
    const board = await findMemberBoard(req.params.boardId, req.user.userId);
    if (!board) return res.status(404).json({ error: "Board not found" });

    const targetUserId = Number(req.params.userId);
    const isSelf = targetUserId === req.user.userId;

    if (!isSelf && board.viewer_role !== "owner") {
      return res.status(403).json({ error: "Only the board owner can remove other members" });
    }

    if (isSelf && board.viewer_role === "owner") {
      return res.status(400).json({
        error: "The owner can't leave their own board — delete the board instead",
      });
    }

    const deleteResult = await pool.query(
      "DELETE FROM board_members WHERE board_id = $1 AND user_id = $2 RETURNING user_id",
      [board.id, targetUserId]
    );
    if (deleteResult.rows.length === 0) {
      return res.status(404).json({ error: "That user is not a member of this board" });
    }

    broadcastToBoard(req.app.get("io"), board.id, "member:removed", { userId: targetUserId });

    // Force-disconnect the removed user's live view of this specific board
    // (their other boards, and other tabs on other boards, are unaffected).
    kickFromBoard(req.app.get("io"), board.id, targetUserId);

    res.status(204).send();
  } catch (err) {
    console.error("Remove member error:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// POST /api/boards/:boardId/lists — create a list on this board, appended
// to the end (new lists always land on the right, like Trello).
router.post(
  "/:boardId/lists",
  [body("name").trim().notEmpty().withMessage("List name is required")],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const board = await findMemberBoard(req.params.boardId, req.user.userId);
      if (!board) return res.status(404).json({ error: "Board not found" });

      const maxResult = await pool.query(
        "SELECT MAX(position) AS max_position FROM lists WHERE board_id = $1",
        [board.id]
      );
      const position = nextAppendPosition(maxResult.rows[0].max_position);

      const result = await pool.query(
        `INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3)
         RETURNING id, board_id, name, position, created_at`,
        [board.id, req.body.name, position]
      );

      const newList = { ...result.rows[0], cards: [] };
      broadcastToBoard(
        req.app.get("io"),
        board.id,
        "list:created",
        { list: newList },
        req.headers["x-socket-id"]
      );

      res.status(201).json({ list: newList });
    } catch (err) {
      console.error("Create list error:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  }
);

module.exports = router;
