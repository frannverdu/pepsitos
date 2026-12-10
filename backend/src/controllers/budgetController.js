const prisma = require('../utils/prisma');
const service = require('../services/budgetService');

module.exports = {
  list: async (req, res) => res.json(await service.list(prisma, req.user, req.valid)),
  suggestions: async (req, res) => res.json(await service.suggestions(prisma, req.user)),
  create: async (req, res) => res.status(201).json(await service.create(prisma, req.user.id, req.valid)),
  createMany: async (req, res) => res.status(201).json(await service.createMany(prisma, req.user.id, req.valid.items)),
  update: async (req, res) => res.json(await service.update(prisma, req.user.id, req.params.id, req.valid)),
  remove: async (req, res) => {
    await service.remove(prisma, req.user.id, req.params.id);
    res.status(204).send();
  },
};
