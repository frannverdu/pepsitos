const prisma = require('../utils/prisma');
const authService = require('../services/authService');

async function login(req, res) {
  res.json(await authService.login(prisma, req.valid.email, req.valid.password));
}

async function me(req, res) {
  res.json(authService.publicUser(req.user));
}

async function updateMe(req, res) {
  res.json(await authService.updateMe(prisma, req.user.id, req.valid));
}

async function changePassword(req, res) {
  await authService.changePassword(prisma, req.user.id, req.valid.current, req.valid.password);
  res.status(204).send();
}

module.exports = { login, me, updateMe, changePassword };
