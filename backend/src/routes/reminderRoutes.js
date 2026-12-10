const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { subscribeSchema, unsubscribeSchema, dismissSchema } = require('../validations/pushValidation');
const c = require('../controllers/reminderController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.post('/dismiss', validate(dismissSchema), c.dismiss);
router.get('/push', c.pushStatus);
router.post('/push/subscribe', validate(subscribeSchema), c.subscribe);
router.post('/push/unsubscribe', validate(unsubscribeSchema), c.unsubscribe);
router.post('/push/test', c.test);

module.exports = router;
