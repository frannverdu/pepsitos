const AppError = require('../utils/AppError');

// Categorías iniciales: [nombre, tipo, color, emoji, [[subcategoría, emoji]...]].
const DEFAULT_CATEGORIES = [
  ['Comida', 'expense', '#22c55e', '🍽️', [['Supermercado', '🛒'], ['Delivery', '🛵'], ['Restaurantes', '🍝'], ['Kiosco y almacén', '🍫']]],
  ['Transporte', 'expense', '#3b82f6', '🚗', [['Combustible', '⛽'], ['Taxi y Uber', '🚕'], ['Transporte público', '🚌'], ['Peajes y estacionamiento', '🅿️'], ['Mantenimiento del auto', '🔧'], ['Seguro del auto', '🛡️']]],
  ['Hogar', 'expense', '#a855f7', '🏠', [['Alquiler', '🔑'], ['Expensas', '🏢'], ['Mantenimiento', '🛠️'], ['Muebles y electro', '🛋️'], ['Limpieza', '🧽'], ['Seguro del hogar', '🛡️']]],
  ['Servicios', 'expense', '#0ea5e9', '💡', [['Luz', '💡'], ['Gas', '🔥'], ['Agua', '💧'], ['Internet', '🌐'], ['Celular', '📱']]],
  ['Suscripciones', 'expense', '#ec4899', '🔁', [['Streaming', '📺'], ['Música', '🎵'], ['Software', '💻'], ['Otras suscripciones', '🔁']]],
  ['Salud', 'expense', '#ef4444', '🩺', [['Prepaga', '🏥'], ['Farmacia', '💊'], ['Consultas', '🩺'], ['Gimnasio', '🏋️']]],
  ['Entretenimiento', 'expense', '#eab308', '🎉', [['Salidas', '🍻'], ['Juegos', '🎮'], ['Eventos', '🎟️'], ['Hobbies', '🎨']]],
  ['Ropa y cuidado personal', 'expense', '#14b8a6', '👕', [['Ropa', '👕'], ['Calzado', '👟'], ['Peluquería y cosmética', '💇']]],
  ['Educación', 'expense', '#6366f1', '📚', [['Cursos', '🎓'], ['Libros', '📖'], ['Cuota escolar', '🏫']]],
  ['Viajes', 'expense', '#06b6d4', '✈️', [['Pasajes', '🎫'], ['Alojamiento', '🏨'], ['Gastos en viaje', '🧳']]],
  ['Impuestos y comisiones', 'expense', '#64748b', '🧾', [['Impuestos', '🧾'], ['Comisiones bancarias', '🏦'], ['Intereses', '📉']]],
  ['Mascotas', 'expense', '#f97316', '🐾', [['Alimento', '🦴'], ['Veterinaria', '🐶']]],
  ['Regalos', 'expense', '#d946ef', '🎁', []],
  ['Otros gastos', 'expense', '#94a3b8', '📦', []],
  ['Sueldo', 'income', '#16a34a', '💼', [['Sueldo', '💼'], ['Aguinaldo', '🎄'], ['Bonos', '⭐']]],
  ['Freelance', 'income', '#0d9488', '💻', []],
  ['Inversiones', 'income', '#2563eb', '📈', [['Intereses', '💹'], ['Dividendos', '💰'], ['Ganancias', '📈']]],
  ['Ventas', 'income', '#65a30d', '🏷️', []],
  ['Otros ingresos', 'income', '#84cc16', '💵', [['Reintegros', '↩️'], ['Regalos recibidos', '🎁']]],
];

// Crea las categorías iniciales si el usuario no tiene ninguna.
async function ensureDefaults(prisma, userId) {
  const count = await prisma.category.count({ where: { userId } });
  if (count > 0) return;
  for (const [name, kind, color, emoji, subs] of DEFAULT_CATEGORIES) {
    await prisma.category.create({
      data: {
        userId, name, kind, color, emoji,
        children: { create: subs.map(([s, e]) => ({ userId, name: s, kind, emoji: e })) },
      },
    });
  }
}

// Lista plana ordenada: cada categoría seguida de sus subcategorías.
async function list(prisma, userId) {
  const rows = await prisma.category.findMany({
    where: { userId },
    orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, kind: true, color: true, emoji: true, archived: true, parentId: true },
  });
  const byParent = new Map();
  for (const r of rows) {
    if (!r.parentId) continue;
    if (!byParent.has(r.parentId)) byParent.set(r.parentId, []);
    byParent.get(r.parentId).push(r);
  }
  const out = [];
  for (const top of rows.filter((r) => !r.parentId)) {
    out.push({ ...top, parentName: null });
    for (const sub of byParent.get(top.id) ?? []) {
      out.push({ ...sub, color: sub.color ?? top.color, parentName: top.name });
    }
  }
  return out;
}

async function getOwned(prisma, userId, id) {
  const c = await prisma.category.findFirst({ where: { id, userId } });
  if (!c) throw new AppError('Categoría no encontrada', 404);
  return c;
}

async function checkParent(prisma, userId, parentId) {
  const parent = await getOwned(prisma, userId, parentId);
  if (parent.parentId) throw new AppError('Una subcategoría no puede tener subcategorías', 400);
  return parent;
}

async function create(prisma, userId, data) {
  const d = { ...data, color: data.color || null, emoji: data.emoji || null, userId };
  if (d.parentId) {
    const parent = await checkParent(prisma, userId, d.parentId);
    d.kind = parent.kind;
  } else {
    delete d.parentId;
    if (!d.kind) throw new AppError('El tipo es obligatorio', 400);
  }
  return prisma.category.create({ data: d });
}

async function update(prisma, userId, id, data) {
  const c = await getOwned(prisma, userId, id);
  const d = { ...data };
  if (d.color === '') d.color = null;
  if (d.emoji === '') d.emoji = null;
  if (d.parentId !== undefined) {
    if (d.parentId) {
      if (d.parentId === id) throw new AppError('Una categoría no puede ser su propia subcategoría', 400);
      const parent = await checkParent(prisma, userId, d.parentId);
      if (parent.kind !== c.kind) throw new AppError('La categoría tiene que ser del mismo tipo', 400);
      const children = await prisma.category.count({ where: { parentId: id } });
      if (children) throw new AppError('Esta categoría tiene subcategorías: no puede pasar a ser subcategoría', 400);
    } else {
      d.parentId = null;
    }
  }
  return prisma.category.update({ where: { id }, data: d });
}

// Al borrar una subcategoría sus movimientos pasan a la categoría de arriba.
// Al borrar una categoría se borran sus subcategorías y los movimientos quedan sin categoría.
async function remove(prisma, userId, id) {
  const c = await getOwned(prisma, userId, id);
  await prisma.$transaction(async (db) => {
    if (c.parentId) {
      await db.transaction.updateMany({ where: { categoryId: id }, data: { categoryId: c.parentId } });
      await db.recurring.updateMany({ where: { categoryId: id }, data: { categoryId: c.parentId } });
    }
    await db.category.delete({ where: { id } });
  });
}

module.exports = { ensureDefaults, list, getOwned, create, update, remove, DEFAULT_CATEGORIES };
