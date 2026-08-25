const jwt = require("jsonwebtoken");

// Attach this to any route that should only work for logged-in users:
//   router.get("/me", requireAuth, handler)
// It reads "Authorization: Bearer <token>", verifies it, and puts the
// decoded payload on req.user so downstream handlers can use it.
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token provided" });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

module.exports = requireAuth;
