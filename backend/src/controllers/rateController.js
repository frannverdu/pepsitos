const prisma = require('../utils/prisma');
const service = require('../services/rateService');

module.exports = {
  list: async (req, res) => res.json(await service.list(prisma, req.user.id)),
  mep: async (req, res) => res.json(await service.mep(prisma, req.user)),
  upsert: async (req, res) => res.status(201).json(await service.upsert(prisma, req.user.id, req.valid)),
  remove: async (req, res) => {
    await service.remove(prisma, req.user.id, req.params.id);
    res.status(204).send();
  },
};
