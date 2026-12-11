const prisma = require('../utils/prisma');
const service = require('../services/cardService');
const { month } = require('../validations/joi');
const AppError = require('../utils/AppError');

function monthParam(req) {
  const { error, value } = month().validate(req.params.month);
  if (error) throw new AppError('Mes inválido', 400);
  return value;
}

module.exports = {
  list: async (req, res) => res.json(await service.list(prisma, req.user.id)),
  upcoming: async (req, res) => res.json(await service.upcoming(prisma, req.user.id)),
  get: async (req, res) => res.json(await service.get(prisma, req.user.id, req.params.id)),
  create: async (req, res) => res.status(201).json(await service.create(prisma, req.user.id, req.valid)),
  update: async (req, res) => res.json(await service.update(prisma, req.user.id, req.params.id, req.valid)),
  remove: async (req, res) => {
    await service.remove(prisma, req.user.id, req.params.id);
    res.status(204).send();
  },
  listStatements: async (req, res) => res.json(await service.listStatements(prisma, req.user.id, req.params.id)),
  getStatement: async (req, res) => res.json(await service.getStatement(prisma, req.user.id, req.params.id, monthParam(req))),
  setStatementDates: async (req, res) =>
    res.json(await service.setStatementDates(prisma, req.user.id, req.params.id, monthParam(req), req.valid)),
};
