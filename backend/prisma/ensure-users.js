// Idempotente: crea o actualiza el usuario de ADMIN_EMAIL / ADMIN_PASSWORD y le
// pone las categorías iniciales si no tiene. Corre en cada arranque ("start").
require('dotenv').config({ quiet: true });
const bcrypt = require('bcrypt');
const prisma = require('../src/utils/prisma');
const { ensureDefaults } = require('../src/services/categoryService');

async function main() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password, ADMIN_NAME: name } = process.env;
  if (!email || !password) {
    console.log('ensure-users: sin ADMIN_EMAIL/ADMIN_PASSWORD, no se crea ningún usuario.');
    return;
  }
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash, isAdmin: true, ...(name ? { name } : {}) },
    create: { email, passwordHash, isAdmin: true, name: name || email.split('@')[0] },
  });
  await ensureDefaults(prisma, user.id);
  console.log(`ensure-users: ${email} listo.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
