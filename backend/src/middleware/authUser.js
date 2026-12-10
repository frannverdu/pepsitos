const { verifyUserToken } = require('../utils/jwt');
const prisma = require('../utils/prisma');

async function authUser(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Falta el token' });
  }

  let payload;
  try {
    payload = verifyUserToken(header.slice('Bearer '.length));
  } catch {
    return res.status(401).json({ error: 'Token inválido o vencido' });
  }

  // Se rechazan tokens de usuarios que ya no existen.
  const user = await prisma.user.findUnique({
    where: { id: payload.id },
    select: { id: true, email: true, name: true, baseCurrency: true, isAdmin: true, tokenVersion: true },
  });
  // Tokens de antes de un cambio de contraseña ya no sirven.
  if (!user || (payload.tv ?? 0) !== user.tokenVersion) return res.status(401).json({ error: 'Token inválido o vencido' });

  req.user = user;
  next();
}

module.exports = authUser;
