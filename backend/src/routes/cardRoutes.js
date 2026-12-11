const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createCardSchema, updateCardSchema, statementDatesSchema } = require('../validations/cardValidation');
const c = require('../controllers/cardController');

// El mes del resumen viene en la URL: YYYY-MM.
const checkMonth = (req, res, next) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(req.params.month) ? next() : res.status(400).json({ error: 'El mes no es válido' }));

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.get('/upcoming', c.upcoming);
router.get('/:id', c.get);
router.post('/', validate(createCardSchema), c.create);
router.patch('/:id', validate(updateCardSchema), c.update);
router.delete('/:id', c.remove);
router.get('/:id/statements', c.listStatements);
router.get('/:id/statements/:month', checkMonth, c.getStatement);
router.put('/:id/statements/:month', checkMonth, validate(statementDatesSchema), c.setStatementDates);

module.exports = router;
