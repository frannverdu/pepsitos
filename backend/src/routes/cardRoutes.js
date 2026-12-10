const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createCardSchema, updateCardSchema, statementDatesSchema } = require('../validations/cardValidation');
const c = require('../controllers/cardController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.get('/:id', c.get);
router.post('/', validate(createCardSchema), c.create);
router.patch('/:id', validate(updateCardSchema), c.update);
router.delete('/:id', c.remove);
router.get('/:id/statements', c.listStatements);
router.get('/:id/statements/:month', c.getStatement);
router.put('/:id/statements/:month', validate(statementDatesSchema), c.setStatementDates);

module.exports = router;
