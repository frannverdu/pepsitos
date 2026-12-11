const { PrismaClient } = require('@prisma/client');
const writeVersion = require('./writeVersion');

const WRITES = new Set(['create', 'createMany', 'createManyAndReturn', 'update', 'updateMany', 'updateManyAndReturn', 'upsert', 'delete', 'deleteMany']);
// Cuentas, tarjetas y préstamos también: al borrarlos se borran sus movimientos en cascada.
const WATCHED = new Set(['Transaction', 'Category', 'Account', 'Card', 'Loan', 'LoanEntry']);

// Cada escritura de movimientos o categorías invalida los cachés derivados
// (por ejemplo, el historial que usan las sugerencias al escribir).
const prisma = new PrismaClient().$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const result = await query(args);
        if (WATCHED.has(model) && WRITES.has(operation)) writeVersion.bump();
        return result;
      },
    },
  },
});

module.exports = prisma;
