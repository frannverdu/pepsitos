const app = require('./app');
const prisma = require('./utils/prisma');
const recurringService = require('./services/recurringService');
const pushService = require('./services/pushService');

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`Finanzas backend escuchando en el puerto ${port}`);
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
  setTimeout(tick, 5000);
  setInterval(tick, 30 * 60 * 1000).unref();
}
