const prisma = require('../utils/prisma');
const service = require('../services/goalService');

module.exports = {
  list: async (req, res) => res.json(await service.list(prisma, req.user.id)),
  create: async (req, res) => res.status(201).json(await service.create(prisma, req.user.id, req.valid)),
  update: async (req, res) => res.json(await service.update(prisma, req.user.id, req.params.id, req.valid)),
  remove: async (req, res) => {
    await service.remove(prisma, req.user.id, req.params.id);
    res.status(204).send();
  },
  addContribution: async (req, res) => res.status(201).json(await service.addContribution(prisma, req.user.id, req.params.id, req.valid)),
  removeContribution: async (req, res) => res.json(await service.removeContribution(prisma, req.user.id, req.params.id, req.params.contributionId)),
};
