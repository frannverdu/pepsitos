const { Router } = require('express');
const authUser = require('../middleware/authUser');
const validate = require('../middleware/validate');
const { createAssetSchema, updateAssetSchema, quoteSchema, refreshSchema } = require('../validations/assetValidation');
const c = require('../controllers/assetController');

const router = Router();
router.use(authUser);
router.get('/', c.list);
router.get('/overview', c.overview);
router.get('/quote', validate(quoteSchema, 'query'), c.quote);
router.post('/prices', validate(refreshSchema), c.refreshPrices);
router.get('/:id', c.get);
router.post('/', validate(createAssetSchema), c.create);
router.patch('/:id', validate(updateAssetSchema), c.update);
router.delete('/:id', c.remove);
router.delete('/:id/valuations/:date', c.removeValuation);

module.exports = router;
