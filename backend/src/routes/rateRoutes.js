const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { upsertRateSchema } = require('../validations/rateValidation');
const c = require('../controllers/rateController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.get('/mep', c.mep);
router.post('/', validate(upsertRateSchema), c.upsert);
router.delete('/:id', c.remove);

module.exports = router;
