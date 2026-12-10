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

// Registro de cuentas nuevas, según REGISTRATION:
//   open (por defecto): cualquiera puede crear una cuenta
//   code: hace falta el código de REGISTRATION_CODE (para invitar solo a algunos)
//   closed: solo el administrador crea usuarios (Ajustes → Usuarios)
function registrationMode() {
  const mode = (process.env.REGISTRATION || 'open').toLowerCase();
  if (mode === 'code' && !process.env.REGISTRATION_CODE) return 'closed';
  return ['open', 'code', 'closed'].includes(mode) ? mode : 'closed';
}

async function register(prisma, { name, email, password, code, baseCurrency }) {
  const mode = registrationMode();
  if (mode === 'closed') throw new AppError('El registro está cerrado: pedile una cuenta al administrador', 403);
  if (mode === 'code' && code !== process.env.REGISTRATION_CODE) throw new AppError('El código de invitación no es correcto', 403);
  email = email.trim().toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw new AppError('Ya hay una cuenta con ese email', 409);
  const user = await prisma.user.create({
    data: { name: name.trim(), email, passwordHash: await bcrypt.hash(password, 10), ...(baseCurrency ? { baseCurrency } : {}) },
  });
  await require('./categoryService').ensureDefaults(prisma, user.id);
  return { token: signUserToken({ id: user.id, email: user.email }), user: publicUser(user) };
}

function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, baseCurrency: u.baseCurrency, isAdmin: Boolean(u.isAdmin) };
}

async function updateMe(prisma, userId, data) {
  return publicUser(await prisma.user.update({ where: { id: userId }, data }));
}

async function changePassword(prisma, userId, current, password) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!(await bcrypt.compare(current, user.passwordHash))) throw new AppError('La contraseña actual no es correcta', 400);
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(password, 10) } });
}

module.exports = { register, registrationMode, login, updateMe, changePassword, publicUser };
