const bcrypt = require('bcrypt');
const { signUserToken } = require('../utils/jwt');
const AppError = require('../utils/AppError');

async function login(prisma, email, password) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError('Email o contraseña incorrectos', 401);
  }
  return {
    token: signUserToken({ id: user.id, email: user.email }),
    user: publicUser(user),
  };
}

function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, baseCurrency: u.baseCurrency };
}

async function updateMe(prisma, userId, data) {
  return publicUser(await prisma.user.update({ where: { id: userId }, data }));
}

module.exports = { login, updateMe, publicUser };
