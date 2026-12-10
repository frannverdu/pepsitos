const jwt = require('jsonwebtoken');

function signUserToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '180d' });
}

function verifyUserToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET);
}

module.exports = { signUserToken, verifyUserToken };
