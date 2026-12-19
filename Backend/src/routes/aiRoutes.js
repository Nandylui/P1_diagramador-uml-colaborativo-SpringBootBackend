// src/routes/aiRoutes.js
// Rutas para la generación de diagramas UML mediante IA
const express = require('express');
const router = express.Router();
const multer = require('multer');
const verificarToken = require('../middlewares/authMiddleware');
const { errorArchivo, limitarIntentos } = require('../middlewares/seguridad');
const { procesarInstruccionIA, generarDesdeImagen } = require('../controllers/aiController');

// Imágenes JPG, PNG o WEBP de hasta 8 MB, en memoria (no se guardan en disco)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(null, true);
        cb(errorArchivo('Formato no compatible. Utiliza JPG, PNG o WEBP.'));
    },
});

// Cada llamada a la IA cuesta cuota: máximo 30 por minuto por IP
const limiteIA = limitarIntentos({ ventanaMs: 60 * 1000, maximo: 30, mensaje: 'Demasiadas peticiones a la IA. Espera un minuto.' });

// Ruta para generar UML con texto/voz (Protegida)
router.post('/generar', verificarToken, limiteIA, procesarInstruccionIA);
router.post('/generar-imagen', verificarToken, limiteIA, upload.single('imagen'), generarDesdeImagen);
// router.post('/vision', verificarToken, upload.single('imagen'), generarDesdeImagen);

// Exportamos el router para que pueda ser usado en app.js
module.exports = router;