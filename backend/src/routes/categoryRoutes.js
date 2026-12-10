const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createCategorySchema, updateCategorySchema } = require('../validations/categoryValidation');
const c = require('../controllers/categoryController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.post('/', validate(createCategorySchema), c.create);
router.patch('/:id', validate(updateCategorySchema), c.update);
router.delete('/:id', c.remove);

module.exports = router;
