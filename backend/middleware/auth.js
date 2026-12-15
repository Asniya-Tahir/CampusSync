const jwt = require("jsonwebtoken");
const pool = require("../db/pool");

async function loadUserFromToken(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  if (!token || !process.env.JWT_SECRET) return null;

  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  const result = await pool.query(
    `SELECT u.user_id, u.full_name, u.email, u.role, u.department_id, u.is_demo,
            COALESCE(u.is_active, true) AS is_active,
            COALESCE(u.token_version, 1) AS token_version,
            d.department_name
     FROM public.users u
     LEFT JOIN public.departments d ON u.department_id = d.department_id
     WHERE u.user_id = $1`,
    [decoded.userId]
  );
  const user = result.rows[0] || null;
  if (!user) return null;
  // Invalidate prior sessions whenever password reset increments token_version
  if (
    (decoded.tokenVersion !== undefined && Number(decoded.tokenVersion) !== Number(user.token_version)) ||
    (decoded.tokenVersion === undefined && Number(user.token_version) > 1)
  ) {
    return null;
  }
  return user;
}

async function requireAuth(req, res, next) {
  try {
    const user = await loadUserFromToken(req);
    if (!user) {
      return res.status(401).json({ message: "Authentication required. Please sign in again." });
    }
    if (user.is_active === false) {
      return res.status(403).json({
        message: "This account has been deactivated. Contact an administrator.",
      });
    }
    if (
      user.is_demo &&
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      process.env.NODE_ENV === "production" &&
      process.env.ALLOW_DEMO_WRITES !== "true"
    ) {
      return res.status(403).json({
        message: "Demo accounts are read-only in production and cannot modify campus data.",
      });
    }
    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired session token." });
  }
}

function requireRole(...allowedRoles) {
  const normalized = allowedRoles.map((r) => r.toLowerCase());
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication required." });
    }
    if (!normalized.includes(String(req.user.role || "").toLowerCase())) {
      return res.status(403).json({
        message: `Access denied. Required role: ${allowedRoles.join(", ")}.`,
      });
    }
    return next();
  };
}

module.exports = { requireAuth, requireRole, loadUserFromToken };
