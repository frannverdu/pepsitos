const prisma = require('../utils/prisma');
const service = require('../services/assetService');

module.exports = {
  list: async (req, res) => res.json(await service.list(prisma, req.user.id)),
  overview: async (req, res) => res.json(await service.overview(prisma, req.user, 12, req.query.currency)),
  quote: async (req, res) => res.json(await service.quote(req.valid)),
  refreshPrices: async (req, res) => res.json(await service.refreshPrices(prisma, req.user.id, req.valid)),
  get: async (req, res) => res.json(await service.get(prisma, req.user.id, req.params.id)),
  create: async (req, res) => res.status(201).json(await service.create(prisma, req.user.id, req.valid)),
  update: async (req, res) => res.json(await service.update(prisma, req.user.id, req.params.id, req.valid)),
  remove: async (req, res) => {
    await service.remove(prisma, req.user.id, req.params.id);
    res.status(204).send();
  },
  removeValuation: async (req, res) => res.json(await service.removeValuation(prisma, req.user.id, req.params.id, req.params.date)),
};
