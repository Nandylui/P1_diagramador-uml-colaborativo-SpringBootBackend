// src/routes/authRoutes.js
// Registro e inicio de sesión, con límite de intentos por IP contra ataques de fuerza bruta
const express = require('express');
const router = express.Router();
const { registrarUsuario, iniciarSesion } = require('../controllers/authController');
const { limitarIntentos } = require('../middlewares/seguridad');

const limiteLogin = limitarIntentos({ ventanaMs: 15 * 60 * 1000, maximo: Number(process.env.LOGIN_MAX_INTENTOS) || 10 });
const limiteRegistro = limitarIntentos({ ventanaMs: 60 * 60 * 1000, maximo: 20 });

router.post('/registro', limiteRegistro, registrarUsuario);
router.post('/login', limiteLogin, iniciarSesion);

module.exports = router;
