const prisma = require('../utils/prisma');
const service = require('../services/reportService');

module.exports = {
  evolution: async (req, res) => res.json(await service.evolution(prisma, req.user, req.valid)),
};
