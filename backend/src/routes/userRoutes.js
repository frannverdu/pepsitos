const { Router } = require('express');
const authUser = require('../middleware/authUser');
const requireAdmin = require('../middleware/requireAdmin');
const validate = require('../middleware/validate');
const { createUserSchema, updateUserSchema } = require('../validations/userValidation');
const c = require('../controllers/userController');

const router = Router();
router.use(authUser, requireAdmin);
router.get('/', c.list);
router.post('/', validate(createUserSchema), c.create);
router.patch('/:id', validate(updateUserSchema), c.update);
router.delete('/:id', c.remove);

module.exports = router;
