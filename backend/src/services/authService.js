const bcrypt = require('bcrypt');
const { signUserToken } = require('../utils/jwt');
const AppError = require('../utils/AppError');

async function login(prisma, email, password) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError('Email o contraseña incorrectos', 401);
  }
  return {
    token: signUserToken(user),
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
  return { token: signUserToken(user), user: publicUser(user) };
}

function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, baseCurrency: u.baseCurrency, isAdmin: Boolean(u.isAdmin) };
}

async function updateMe(prisma, userId, data) {
  return publicUser(await prisma.user.update({ where: { id: userId }, data }));
}

// Cambia la contraseña y cierra las sesiones de los otros dispositivos: devuelve
// un token nuevo para seguir en este.
async function changePassword(prisma, userId, current, password) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!(await bcrypt.compare(current, user.passwordHash))) throw new AppError('La contraseña actual no es correcta', 400);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await bcrypt.hash(password, 10), tokenVersion: { increment: 1 } },
  });
  return { token: signUserToken(updated), user: publicUser(updated) };
}

// Borra la cuenta con todos sus datos (cuentas, tarjetas, movimientos...).
// El administrador no puede: dejaría la app sin nadie que la administre.
async function deleteMe(prisma, userId, password) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!(await bcrypt.compare(password, user.passwordHash))) throw new AppError('La contraseña no es correcta', 400);
  if (user.isAdmin) throw new AppError('Sos administrador: pasale el rol a otro usuario antes de borrar tu cuenta', 400);
  await prisma.user.delete({ where: { id: userId } });
}

// Primeros pasos de la guía de inicio: si ya tiene cuentas, tarjetas, movimientos,
// presupuestos y gastos fijos.
async function progress(prisma, userId) {
  const [accounts, cards, transactions, budgets, recurrings] = await Promise.all([
    prisma.account.count({ where: { userId } }),
    prisma.card.count({ where: { userId } }),
    prisma.transaction.count({ where: { userId } }),
    prisma.budget.count({ where: { userId } }),
    prisma.recurring.count({ where: { userId } }),
  ]);
  return { accounts, cards, transactions, budgets, recurrings };
}

module.exports = { register, registrationMode, login, progress, updateMe, changePassword, deleteMe, publicUser };
