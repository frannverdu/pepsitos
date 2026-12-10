const prisma = require('../utils/prisma');
const service = require('../services/summaryService');

module.exports = {
  monthly: async (req, res) => res.json(await service.monthly(prisma, req.user, req.valid.month)),
};
