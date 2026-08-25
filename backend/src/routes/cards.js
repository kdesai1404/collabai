const express = require("express");
const { body, validationResult } = require("express-validator");
const pool = require("../config/db");
const requireAuth = require("../middleware/requireAuth");
const { findMemberCard, findMemberList } = require("../utils/ownership");
const { positionBetween } = require("../utils/position");
const { broadcastToBoard } = require("../sockets");

const router = express.Router();

router.use(requireAuth);

// PATCH /api/cards/:cardId — edit title/description, and/or move the card
// (optionally to a different list) by giving the ids of the cards that
// should end up before/after it in the *destination* list. Covers both
// "reorder within a list" and "drag to another list" with the same shape.
router.patch(
  "/:cardId",
  [
    body("title").optional().trim().notEmpty().withMessage("Card title cannot be empty"),
    body("description").optional().trim(),
    body("listId").optional().isInt().toInt(),
    body("beforeId").optional({ nullable: true }).isInt().toInt(),
    body("afterId").optional({ nullable: true }).isInt().toInt(),
  ],
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    try {
      const card = await findMemberCard(req.params.cardId, req.user.userId);
      if (!card) return res.status(404).json({ error: "Card not found" });

      const updates = {
        title: card.title,
        description: card.description,
        list_id: card.list_id,
        position: card.position,
      };

      if (req.body.title !== undefined) updates.title = req.body.title;
      if (req.body.description !== undefined) updates.description = req.body.description;

      const movingLists = req.body.listId !== undefined && req.body.listId !== card.list_id;

      if (movingLists) {
        // Verify the destination list is owned by the same user before
        // letting the card move there.
        const destination = await findMemberList(req.body.listId, req.user.userId);
        if (!destination) return res.status(404).json({ error: "Destination list not found" });
        // A card's kanban board is part of its identity — moving it onto a
        // different board isn't a thing the UI ever asks for, so treat a
        // request to do so as a bad request rather than silently honoring it.
        if (destination.board_id !== card.board_id) {
          return res.status(400).json({ error: "Cannot move a card to a different board" });
        }
        updates.list_id = destination.id;
      }

      if (movingLists || req.body.beforeId !== undefined || req.body.afterId !== undefined) {
        // Neighbor positions are looked up fresh here, not taken from
        // whatever the client last saw — so even if two people are
        // reordering the same list at once, each move lands relative to
        // the list's actual current state, not a stale snapshot.
        const [beforeRow, afterRow] = await Promise.all([
          req.body.beforeId
            ? pool.query("SELECT position FROM cards WHERE id = $1 AND list_id = $2", [
                req.body.beforeId,
                updates.list_id,
              ])
            : Promise.resolve({ rows: [] }),
          req.body.afterId
            ? pool.query("SELECT position FROM cards WHERE id = $1 AND list_id = $2", [
                req.body.afterId,
                updates.list_id,
              ])
            : Promise.resolve({ rows: [] }),
        ]);
        updates.position = positionBetween(
          beforeRow.rows[0]?.position,
          afterRow.rows[0]?.position
        );
      }

      const result = await pool.query(
        `UPDATE cards SET title = $1, description = $2, list_id = $3, position = $4
         WHERE id = $5
         RETURNING id, list_id, title, description, position, created_at`,
        [updates.title, updates.description, updates.list_id, updates.position, card.id]
      );

      const updatedCard = result.rows[0];
      broadcastToBoard(
        req.app.get("io"),
        card.board_id,
        "card:updated",
        { card: updatedCard, fromListId: movingLists ? card.list_id : undefined },
        req.headers["x-socket-id"]
      );

      res.json({ card: updatedCard });
    } catch (err) {
      console.error("Update card error:", err.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  }
);

// DELETE /api/cards/:cardId
router.delete("/:cardId", async (req, res) => {
  try {
    const card = await findMemberCard(req.params.cardId, req.user.userId);
    if (!card) return res.status(404).json({ error: "Card not found" });

    await pool.query("DELETE FROM cards WHERE id = $1", [card.id]);

    broadcastToBoard(
      req.app.get("io"),
      card.board_id,
      "card:deleted",
      { cardId: card.id, listId: card.list_id },
      req.headers["x-socket-id"]
    );

    res.status(204).send();
  } catch (err) {
    console.error("Delete card error:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

module.exports = router;
