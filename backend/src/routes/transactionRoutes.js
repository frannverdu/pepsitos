const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const {
  createTransactionSchema, updateTransactionSchema, listTransactionsQuerySchema, suggestQuerySchema, quickQuerySchema,
} = require('../validations/transactionValidation');
const c = require('../controllers/transactionController');

const router = Router();
router.use(authUser);
router.get('/', validate(listTransactionsQuerySchema, 'query'), c.list);
router.get('/export.csv', c.exportCsv);
router.get('/suggestions', validate(suggestQuerySchema, 'query'), c.suggestions);
router.get('/guess', validate(suggestQuerySchema, 'query'), c.guess);
router.get('/quick', validate(quickQuerySchema, 'query'), c.quick);
router.post('/', validate(createTransactionSchema), c.create);
router.patch('/:id', validate(updateTransactionSchema), c.update);
router.delete('/:id', c.remove);

module.exports = router;
