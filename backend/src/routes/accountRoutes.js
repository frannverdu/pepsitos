const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createAccountSchema, updateAccountSchema } = require('../validations/accountValidation');
const c = require('../controllers/accountController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.get('/trend', c.trend);
router.get('/:id', c.get);
router.post('/', validate(createAccountSchema), c.create);
router.patch('/:id', validate(updateAccountSchema), c.update);
router.delete('/:id', c.remove);

module.exports = router;
