// Agrega a cada fila su categoría ({ name, color, emoji, parentId, parent })
// con una sola consulta de las categorías de la persona. Con muchos movimientos
// es bastante más rápido que pedirle a Prisma la relación en cada fila.
async function attachCategories(prisma, userId, rows) {
  const list = await prisma.category.findMany({
    where: { userId },
    select: { id: true, name: true, color: true, emoji: true, parentId: true },
  });
  const byId = new Map(list.map((c) => [c.id, c]));
  const full = new Map();
  for (const c of list) {
    const p = c.parentId ? byId.get(c.parentId) : null;
    full.set(c.id, {
      name: c.name, color: c.color, emoji: c.emoji, parentId: c.parentId,
      parent: p ? { name: p.name, color: p.color, emoji: p.emoji } : null,
    });
  }
  for (const r of rows) r.category = r.categoryId ? full.get(r.categoryId) ?? null : null;
  return rows;
}

module.exports = attachCategories;
