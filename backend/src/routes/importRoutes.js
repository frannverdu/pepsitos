const express = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { previewSchema, commitSchema } = require('../validations/importValidation');
const c = require('../controllers/importController');

const router = express.Router();
router.use(authUser);
router.get('/', c.status);
router.post('/preview', validate(previewSchema), c.preview);
router.post('/commit', validate(commitSchema), c.commit);

module.exports = router;
