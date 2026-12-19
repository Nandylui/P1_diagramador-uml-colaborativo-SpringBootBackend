// src/controllers/authController.js
// Registro e inicio de sesión de usuarios (CU1 y CU2)
//  - Los datos se validan en el servidor, no solo en el formulario
//  - Las contraseñas se guardan cifradas con bcrypt
//  - El login responde igual si falla el correo o la contraseña (no revela qué cuentas existen)

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../config/db');

const EMAIL_VALIDO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_PASSWORD = 6;
const MAX_PASSWORD = 72; // bcrypt solo usa los primeros 72 bytes
const DURACION_SESION = process.env.JWT_EXPIRES_IN || '8h';

const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

// Devuelve el mensaje de error o null si los datos son válidos
const validarRegistro = ({ username, email, password }) => {
    if (!username || !email || !password) return 'Nombre de usuario, correo y contraseña son obligatorios';
    if (username.length < 3 || username.length > 50) return 'El nombre de usuario debe tener entre 3 y 50 caracteres';
    if (email.length > 120 || !EMAIL_VALIDO.test(email)) return 'El correo electrónico no es válido';
    if (password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`;
    if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD) return 'La contraseña es demasiado larga';
    return null;
};

// CU1: Registro de usuario
const registrarUsuario = async (req, res) => {
    const username = texto(req.body?.username);
    const email = texto(req.body?.email).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const error = validarRegistro({ username, email, password });
    if (error) return res.status(400).json({ error });

    try {
        const userExist = await db.query('SELECT 1 FROM usuarios WHERE LOWER(email) = $1', [email]);
        if (userExist.rows.length > 0) {
            return res.status(409).json({ error: 'El correo electrónico ya se encuentra registrado' });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const newUser = await db.query(
            'INSERT INTO usuarios (username, email, password) VALUES ($1, $2, $3) RETURNING id, username, email',
            [username, email, hashedPassword]
        );

        res.status(201).json({
            mensaje: 'Usuario registrado exitosamente',
            usuario: newUser.rows[0],
        });
    } catch (error) {
        console.error('Error en el registro:', error);
        res.status(500).json({ error: 'Error interno del servidor al registrar el usuario' });
    }
};

// CU2: Inicio de sesión
const iniciarSesion = async (req, res) => {
    const email = texto(req.body?.email).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
        return res.status(400).json({ error: 'Correo y contraseña son obligatorios' });
    }

    try {
        const result = await db.query('SELECT * FROM usuarios WHERE LOWER(email) = $1', [email]);
        const usuario = result.rows[0];
        const passwordValida = usuario ? await bcrypt.compare(password, usuario.password) : false;

        if (!passwordValida) {
            return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
        }

        const token = jwt.sign({ id: usuario.id, email: usuario.email }, process.env.JWT_SECRET, {
            expiresIn: DURACION_SESION,
        });

        res.status(200).json({
            mensaje: 'Inicio de sesión exitoso',
            token,
            usuario: {
                id: usuario.id,
                username: usuario.username,
                email: usuario.email,
            },
        });
    } catch (error) {
        console.error('Error en el login:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

module.exports = { registrarUsuario, iniciarSesion, validarRegistro };
