const prisma = require('../utils/prisma');
const service = require('../services/importService');

module.exports = {
  status: async (req, res) => res.json(service.status()),
  preview: async (req, res) => res.json(await service.preview(prisma, req.user.id, req.valid)),
  commit: async (req, res) => res.status(201).json(await service.commit(prisma, req.user.id, req.valid)),
};
