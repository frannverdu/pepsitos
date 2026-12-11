const prisma = require('../utils/prisma');
const service = require('../services/transactionService');
const suggestionService = require('../services/suggestionService');
const { scopeQuerySchema } = require('../validations/transactionValidation');

const scope = (req) => scopeQuerySchema.validate({ scope: req.query.scope }).value?.scope ?? 'one';

module.exports = {
  list: async (req, res) => res.json(await service.list(prisma, req.user.id, req.valid)),
  create: async (req, res) => res.status(201).json(await service.create(prisma, req.user.id, req.valid)),
  update: async (req, res) => res.json(await service.update(prisma, req.user.id, req.params.id, req.valid, scope(req))),
  remove: async (req, res) => {
    await service.remove(prisma, req.user.id, req.params.id, scope(req));
    res.status(204).send();
  },
  quick: async (req, res) => res.json(await suggestionService.quick(prisma, req.user.id, req.valid.kind)),
  guess: async (req, res) =>
    res.json(await suggestionService.guess(prisma, req.user.id, req.valid.q, req.valid.kind ?? 'expense')),
  suggestions: async (req, res) =>
    res.json(await suggestionService.suggest(prisma, req.user.id, req.valid.q, { kind: req.valid.kind })),
  exportCsv: async (req, res) => {
    const csv = await service.exportCsv(prisma, req.user.id);
    res.set('Content-Disposition', `attachment; filename="pepsitos-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.type('text/csv').send(`﻿${csv}`);
  },
};
