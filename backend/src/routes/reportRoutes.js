const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { evolutionQuerySchema, monthlyQuerySchema } = require('../validations/reportValidation');
const c = require('../controllers/reportController');

const router = Router();
router.use(authUser);
router.get('/evolution', validate(evolutionQuerySchema, 'query'), c.evolution);
router.get('/prices', c.prices);
router.get('/monthly', validate(monthlyQuerySchema, 'query'), c.monthly);

module.exports = router;
