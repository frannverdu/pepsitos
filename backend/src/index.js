require('dotenv').config({ quiet: true });
const prisma = require('./utils/prisma');

// Sin clave para firmar las sesiones no se puede arrancar.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  console.error('Falta JWT_SECRET (un texto aleatorio de al menos 16 caracteres). Ver backend/.env.example.');
  process.exit(1);
}

const app = require('./app');
const recurringService = require('./services/recurringService');
const pushService = require('./services/pushService');

const port = process.env.PORT || 3000;

const server = app.listen(port, () => {
  console.log(`Pepsitos backend escuchando en el puerto ${port}`);
});

// Tareas periódicas: cargar gastos fijos automáticos y mandar los recordatorios del día.
async function tick() {
  try {
    await recurringService.processDue(prisma);
    await pushService.dailyReminders(prisma);
  } catch (err) {
    console.error('Tarea periódica:', err.message);
  }
}
if (process.env.NODE_ENV !== 'test') {
  setTimeout(tick, 5000).unref();
  setInterval(tick, 30 * 60 * 1000).unref();
}

// Al redesplegar, Railway (y Docker) mandan SIGTERM: se terminan los pedidos en curso.
function shutdown(signal) {
  console.log(`${signal}: cerrando...`);
  server.close(() => prisma.$disconnect().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 10000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
