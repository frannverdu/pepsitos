const bcrypt = require('bcrypt');
const AppError = require('../utils/AppError');
const { ensureDefaults } = require('./categoryService');

// Administración de usuarios. Cada usuario ve solo sus propios datos.
function serialize(u) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    baseCurrency: u.baseCurrency,
    isAdmin: u.isAdmin,
    createdAt: u.createdAt,
    transactions: u._count?.transactions ?? 0,
  };
}

async function list(prisma) {
  const users = await prisma.user.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { transactions: true } } },
  });
  return users.map(serialize);
}

async function getUser(prisma, id) {
  const u = await prisma.user.findUnique({ where: { id }, include: { _count: { select: { transactions: true } } } });
  if (!u) throw new AppError('Usuario no encontrado', 404);
  return u;
}

async function create(prisma, { password, ...data }) {
  const exists = await prisma.user.findUnique({ where: { email: data.email } });
  if (exists) throw new AppError('Ya hay un usuario con ese email', 409);
  const u = await prisma.user.create({
    data: { ...data, name: data.name || data.email.split('@')[0], passwordHash: await bcrypt.hash(password, 10) },
  });
  await ensureDefaults(prisma, u.id);
  return serialize(await getUser(prisma, u.id));
}

async function update(prisma, adminId, id, { password, ...data }) {
  const u = await getUser(prisma, id);
  if (id === adminId && data.isAdmin === false) throw new AppError('No podés quitarte el rol de administrador', 400);
  if (data.email && data.email !== u.email) {
    const exists = await prisma.user.findUnique({ where: { email: data.email } });
    if (exists) throw new AppError('Ya hay un usuario con ese email', 409);
  }
  if (password) {
    data.passwordHash = await bcrypt.hash(password, 10);
    data.tokenVersion = { increment: 1 };
  }
  await prisma.user.update({ where: { id }, data });
  return serialize(await getUser(prisma, id));
}

async function remove(prisma, adminId, id) {
  if (id === adminId) throw new AppError('No podés borrar tu propio usuario', 400);
  await getUser(prisma, id);
  await prisma.user.delete({ where: { id } });
}

module.exports = { list, create, update, remove };
