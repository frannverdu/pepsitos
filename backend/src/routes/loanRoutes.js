const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createLoanSchema, updateLoanSchema, entrySchema } = require('../validations/loanValidation');
const c = require('../controllers/loanController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.post('/', validate(createLoanSchema), c.create);
router.patch('/:id', validate(updateLoanSchema), c.update);
router.delete('/:id', c.remove);
router.post('/:id/entries', validate(entrySchema), c.addEntry);
router.delete('/:id/entries/:entryId', c.removeEntry);

module.exports = router;
