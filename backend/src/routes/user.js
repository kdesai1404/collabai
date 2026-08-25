const express = require("express");
const pool = require("../config/db");
const requireAuth = require("../middleware/requireAuth");

const router = express.Router();

// GET /api/users/me — returns the logged-in user's profile.
// This exists mainly so the frontend can verify a stored token is still
// valid on app load, and so you have one real protected route to point to
// when an interviewer asks "show me how auth works end to end."
router.get("/me", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, name, email, created_at FROM users WHERE id = $1",
      [req.user.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    res.json({ user: result.rows[0] });
  } catch (err) {
    console.error("Fetch profile error:", err.message);
    res.status(500).json({ error: "Something went wrong" });
  }
});

module.exports = router;
