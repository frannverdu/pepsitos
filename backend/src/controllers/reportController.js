const prisma = require('../utils/prisma');
const service = require('../services/reportService');
const monthly = require('../services/monthlyService');
const suggestions = require('../services/suggestionService');

module.exports = {
  evolution: async (req, res) => res.json(await service.evolution(prisma, req.user, req.valid)),
  prices: async (req, res) => res.json(await suggestions.priceChanges(prisma, req.user.id)),
  monthly: async (req, res) => res.json(await monthly.month(prisma, req.user, req.valid)),
};
