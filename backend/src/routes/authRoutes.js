const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const rateLimit = require('../middleware/rateLimit');
const { deleteMeSchema, registerSchema, loginSchema, updateMeSchema, changePasswordSchema } = require('../validations/authValidation');
const c = require('../controllers/authController');

const router = Router();
// Límite de intentos por IP para frenar a quien pruebe contraseñas o cree cuentas en masa.
router.get('/config', c.config);
router.post('/login', rateLimit({ max: 20, windowMs: 15 * 60 * 1000 }), validate(loginSchema), c.login);
router.post('/register', rateLimit({ max: 5, windowMs: 60 * 60 * 1000 }), validate(registerSchema), c.register);
router.get('/me', authUser, c.me);
router.get('/me/progress', authUser, c.progress);
router.patch('/me', authUser, validate(updateMeSchema), c.updateMe);

router.post('/me/password', authUser, rateLimit({ max: 10, windowMs: 15 * 60 * 1000 }), validate(changePasswordSchema), c.changePassword);
router.post('/me/delete', authUser, rateLimit({ max: 10, windowMs: 15 * 60 * 1000 }), validate(deleteMeSchema), c.deleteMe);

module.exports = router;
