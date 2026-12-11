const prisma = require('../utils/prisma');
const service = require('../services/accountService');

module.exports = {
  list: async (req, res) => res.json(await service.list(prisma, req.user.id)),
  trend: async (req, res) => res.json(await service.trend(prisma, req.user.id)),
  get: async (req, res) => res.json(await service.get(prisma, req.user.id, req.params.id)),
  create: async (req, res) => res.status(201).json(await service.create(prisma, req.user.id, req.valid)),
  update: async (req, res) => res.json(await service.update(prisma, req.user.id, req.params.id, req.valid)),
  remove: async (req, res) => {
    await service.remove(prisma, req.user.id, req.params.id);
    res.status(204).send();
  },
};
