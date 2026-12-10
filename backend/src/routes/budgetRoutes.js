const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createBudgetSchema, updateBudgetSchema, createManySchema, listBudgetSchema } = require('../validations/budgetValidation');
const c = require('../controllers/budgetController');

const router = Router();
router.use(authUser);
router.get('/', validate(listBudgetSchema, 'query'), c.list);
router.get('/suggestions', c.suggestions);
router.post('/', validate(createBudgetSchema), c.create);
router.post('/bulk', validate(createManySchema), c.createMany);
router.patch('/:id', validate(updateBudgetSchema), c.update);
router.delete('/:id', c.remove);

module.exports = router;
