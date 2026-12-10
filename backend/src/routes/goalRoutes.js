const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createGoalSchema, updateGoalSchema, contributionSchema } = require('../validations/goalValidation');
const c = require('../controllers/goalController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.post('/', validate(createGoalSchema), c.create);
router.patch('/:id', validate(updateGoalSchema), c.update);
router.delete('/:id', c.remove);
router.post('/:id/contributions', validate(contributionSchema), c.addContribution);
router.delete('/:id/contributions/:contributionId', c.removeContribution);

module.exports = router;
