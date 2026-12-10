const AppError = require('../utils/AppError');

const DEFAULT_CATEGORIES = [
  ['Supermercado', 'expense', '#22c55e'],
  ['Comida afuera', 'expense', '#f97316'],
  ['Transporte', 'expense', '#3b82f6'],
  ['Hogar', 'expense', '#a855f7'],
  ['Servicios', 'expense', '#0ea5e9'],
  ['Suscripciones', 'expense', '#ec4899'],
  ['Salud', 'expense', '#ef4444'],
  ['Entretenimiento', 'expense', '#eab308'],
  ['Ropa', 'expense', '#14b8a6'],
  ['Educación', 'expense', '#6366f1'],
  ['Viajes', 'expense', '#06b6d4'],
  ['Impuestos', 'expense', '#64748b'],
  ['Otros gastos', 'expense', '#94a3b8'],
  ['Sueldo', 'income', '#16a34a'],
  ['Freelance', 'income', '#0d9488'],
  ['Inversiones', 'income', '#2563eb'],
  ['Otros ingresos', 'income', '#84cc16'],
];

// Crea las categorías iniciales si el usuario no tiene ninguna.
async function ensureDefaults(prisma, userId) {
  const count = await prisma.category.count({ where: { userId } });
  if (count > 0) return;
  await prisma.category.createMany({
    data: DEFAULT_CATEGORIES.map(([name, kind, color]) => ({ userId, name, kind, color })),
  });
}

function list(prisma, userId) {
  return prisma.category.findMany({
    where: { userId },
    orderBy: [{ archived: 'asc' }, { kind: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, kind: true, color: true, archived: true },
  });
}

async function getOwned(prisma, userId, id) {
  const c = await prisma.category.findFirst({ where: { id, userId } });
  if (!c) throw new AppError('Categoría no encontrada', 404);
  return c;
}

function create(prisma, userId, data) {
  return prisma.category.create({ data: { ...data, userId } });
}

async function update(prisma, userId, id, data) {
  await getOwned(prisma, userId, id);
  return prisma.category.update({ where: { id }, data });
}

async function remove(prisma, userId, id) {
  await getOwned(prisma, userId, id);
  await prisma.category.delete({ where: { id } });
}

module.exports = { ensureDefaults, list, getOwned, create, update, remove, DEFAULT_CATEGORIES };
