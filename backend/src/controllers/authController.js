const prisma = require('../utils/prisma');
const authService = require('../services/authService');

async function login(req, res) {
  res.json(await authService.login(prisma, req.valid.email, req.valid.password));
}

async function register(req, res) {
  res.status(201).json(await authService.register(prisma, req.valid));
}

// Lo que la pantalla de inicio necesita saber antes de entrar.
function config(req, res) {
  res.json({ registration: authService.registrationMode() });
}

async function me(req, res) {
  res.json(authService.publicUser(req.user));
}

// Para la guía de inicio: qué cosas ya cargó.
async function progress(req, res) {
  res.json(await authService.progress(prisma, req.user.id));
}

async function updateMe(req, res) {
  res.json(await authService.updateMe(prisma, req.user.id, req.valid));
}

async function changePassword(req, res) {
  res.json(await authService.changePassword(prisma, req.user.id, req.valid.current, req.valid.password));
}

async function deleteMe(req, res) {
  await authService.deleteMe(prisma, req.user.id, req.valid.password);
  res.status(204).send();
}

module.exports = { register, config, login, me, progress, updateMe, changePassword, deleteMe };
