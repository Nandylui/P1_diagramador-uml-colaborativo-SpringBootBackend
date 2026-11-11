
const express = require('express');
const router = express.Router();

const verificarToken = require('../middlewares/authMiddleware');

const {
    obtenerMensajes,
    guardarMensaje
} = require('../controllers/aiChatController');

// Recuperar conversaciones de una sala
router.get('/:roomId/mensajes', verificarToken, obtenerMensajes);

// Guardar una pregunta de un colaborador
router.post('/:roomId/mensajes', verificarToken, guardarMensaje);

module.exports = router;
