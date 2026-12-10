const prisma = require('../utils/prisma');
const service = require('../services/recurringService');

module.exports = {
  list: async (req, res) => res.json(await service.list(prisma, req.user.id)),
  create: async (req, res) => res.status(201).json(await service.create(prisma, req.user.id, req.valid)),
  update: async (req, res) => res.json(await service.update(prisma, req.user.id, req.params.id, req.valid)),
  remove: async (req, res) => {
    await service.remove(prisma, req.user.id, req.params.id);
    res.status(204).send();
  },
  register: async (req, res) => res.status(201).json(await service.register(prisma, req.user.id, req.params.id, req.valid)),
  skip: async (req, res) => res.json(await service.skip(prisma, req.user.id, req.params.id)),
};
