const prisma = require('../utils/prisma');
const service = require('../services/reportService');
const monthly = require('../services/monthlyService');

module.exports = {
  evolution: async (req, res) => res.json(await service.evolution(prisma, req.user, req.valid)),
  monthly: async (req, res) => res.json(await monthly.month(prisma, req.user, req.valid)),
};
