const express = require("express");
const { body, validationResult } = require("express-validator");
const pool = require("../config/db");
const requireAuth = require("../middleware/requireAuth");
const { findMemberList } = require("../utils/ownership");
const { nextAppendPosition, positionBetween } = require("../utils/position");
const { broadcastToBoard } = require("../sockets");

const router = express.Router();

router.use(requireAuth);

// PATCH /api/lists/:listId — rename and/or reorder within its board.
// Reordering sends { beforeId, afterId } (the ids of the lists that should
// end up on either side) rather than a raw number, so the frontend never
// has to know or compute position values itself.
router.patch(
  "/:listId",
  [
    body("name").optional().trim().notEmpty().withMessage("List name cannot be empty"),
    body("beforeId").optional({ nullable: true }).isInt().toInt(),
    body("afterId").optional({ nullable: true }).isInt().toInt(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const list = await findMemberList(req.params.listId, req.user.userId);
      if (!list) return res.status(404).json({ error: "List not found" });

      const updates = { name: list.name, position: list.position };

      if (req.body.name !== undefined) {
        updates.name = req.body.name;
      }

      if (req.body.beforeId !== undefined || req.body.afterId !== undefined) {
        const [beforeRow, afterRow] = await Promise.all([
          req.body.beforeId
            ? pool.query("SELECT position FROM lists WHERE id = $1 AND board_id = $2", [
                req.body.beforeId,
                list.board_id,
              ])
            : Promise.resolve({ rows: [] }),
          req.body.afterId
            ? pool.query("SELECT position FROM lists WHERE id = $1 AND board_id = $2", [
                req.body.afterId,
                list.board_id,
              ])
            : Promise.resolve({ rows: [] }),
        ]);
        updates.position = positionBetween(
          beforeRow.rows[0]?.position,
          afterRow.rows[0]?.position
        );
      }

      const result = await pool.query(
        `UPDATE lists SET name = $1, position = $2 WHERE id = $3
         RETURNING id, board_id, name, position, created_at`,
        [updates.name, updates.position, list.id]
      );

      const updatedList = result.rows[0];
      broadcastToBoard(
        req.app.get("io"),
        list.board_id,
        "list:updated",
        { list: updatedList },
        req.headers["x-socket-id"]
      );

      res.json({ list: updatedList });
    } catch (err) {
      console.error("Update list error:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  }
);

// DELETE /api/lists/:listId — cascades to its cards via FK.
router.delete("/:listId", async (req, res) => {
  try {
    const list = await findMemberList(req.params.listId, req.user.userId);
    if (!list) return res.status(404).json({ error: "List not found" });

    await pool.query("DELETE FROM lists WHERE id = $1", [list.id]);

    broadcastToBoard(
      req.app.get("io"),
      list.board_id,
      "list:deleted",
      { listId: list.id },
      req.headers["x-socket-id"]
    );

    res.status(204).send();
  } catch (err) {
    console.error("Delete list error:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

// POST /api/lists/:listId/cards — create a card, appended to the bottom
// of the list.
router.post(
  "/:listId/cards",
  [
    body("title").trim().notEmpty().withMessage("Card title is required"),
    body("description").optional().trim(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const list = await findMemberList(req.params.listId, req.user.userId);
      if (!list) return res.status(404).json({ error: "List not found" });

      const maxResult = await pool.query(
        "SELECT MAX(position) AS max_position FROM cards WHERE list_id = $1",
        [list.id]
      );
      const position = nextAppendPosition(maxResult.rows[0].max_position);

      const result = await pool.query(
        `INSERT INTO cards (list_id, title, description, position)
         VALUES ($1, $2, $3, $4)
         RETURNING id, list_id, title, description, position, created_at`,
        [list.id, req.body.title, req.body.description || "", position]
      );

      const newCard = result.rows[0];
      broadcastToBoard(
        req.app.get("io"),
        list.board_id,
        "card:created",
        { card: newCard },
        req.headers["x-socket-id"]
      );

      res.status(201).json({ card: newCard });
    } catch (err) {
      console.error("Create card error:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  }
);

module.exports = router;
