const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { summaryQuerySchema } = require('../validations/summaryValidation');
const c = require('../controllers/summaryController');

const router = Router();
router.use(authUser);
router.get('/', validate(summaryQuerySchema, 'query'), c.monthly);

module.exports = router;
