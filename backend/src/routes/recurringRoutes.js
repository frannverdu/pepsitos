const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createRecurringSchema, updateRecurringSchema, registerRecurringSchema } = require('../validations/recurringValidation');
const c = require('../controllers/recurringController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.post('/', validate(createRecurringSchema), c.create);
router.patch('/:id', validate(updateRecurringSchema), c.update);
router.delete('/:id', c.remove);
router.post('/:id/register', validate(registerRecurringSchema), c.register);
router.post('/:id/skip', c.skip);

module.exports = router;
