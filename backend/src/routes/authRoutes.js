const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { loginSchema, updateMeSchema } = require('../validations/authValidation');
const c = require('../controllers/authController');

const router = Router();
router.post('/login', validate(loginSchema), c.login);
router.get('/me', authUser, c.me);
router.patch('/me', authUser, validate(updateMeSchema), c.updateMe);

module.exports = router;
