const express = require('express');
const authUser = require('../middleware/authUser');
const rateLimit = require('../middleware/rateLimit');
const validate = require('../middleware/validate');
const { previewSchema, commitSchema } = require('../validations/importValidation');
const c = require('../controllers/importController');

const router = express.Router();
router.use(authUser);
// PDF y fotos en base64: cuerpo grande, pero solo después de comprobar el usuario.
router.use(express.json({ limit: '25mb' }));
router.get('/', c.status);
// Leer con Claude cuesta plata (la clave es del dueño de la app): un tope por usuario.
const aiLimit = rateLimit({
  max: Number(process.env.IMPORT_AI_DAILY_LIMIT || 20),
  windowMs: 24 * 60 * 60 * 1000,
  key: (req) => req.user.id,
  skip: (req) => !req.body?.file,
  message: 'Llegaste al límite de lecturas con IA de hoy. Podés pegar el texto del resumen.',
  inTests: true,
});
router.post('/preview', aiLimit, validate(previewSchema), c.preview);
router.post('/commit', validate(commitSchema), c.commit);

module.exports = router;
