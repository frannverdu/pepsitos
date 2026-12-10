const jwt = require('jsonwebtoken');

// El token lleva la versión de sesión del usuario (tv): al cambiar la contraseña
// sube y los tokens anteriores dejan de servir.
function signUserToken(user) {
  return jwt.sign({ id: user.id, email: user.email, tv: user.tokenVersion ?? 0 }, process.env.JWT_SECRET, { expiresIn: '180d' });
}

function verifyUserToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

module.exports = { signUserToken, verifyUserToken };
