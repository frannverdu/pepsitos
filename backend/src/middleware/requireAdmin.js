// Después de authUser: deja pasar solo a los administradores.
function requireAdmin(req, res, next) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: 'Solo un administrador puede hacer esto' });
  next();
}

module.exports = requireAdmin;
