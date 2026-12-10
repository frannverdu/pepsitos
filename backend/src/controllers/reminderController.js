const prisma = require('../utils/prisma');
const reminderService = require('../services/reminderService');
const pushService = require('../services/pushService');

module.exports = {
  list: async (req, res) => res.json(await reminderService.list(prisma, req.user.id)),
  dismiss: async (req, res) => res.json(await reminderService.dismiss(prisma, req.user.id, req.valid.key)),
  pushStatus: async (req, res) => res.json(await pushService.status(prisma, req.user.id)),
  subscribe: async (req, res) => res.json(await pushService.subscribe(prisma, req.user.id, req.valid)),
  unsubscribe: async (req, res) => res.json(await pushService.unsubscribe(prisma, req.user.id, req.valid.endpoint)),
  test: async (req, res) => res.json(await pushService.test(prisma, req.user.id)),
};
