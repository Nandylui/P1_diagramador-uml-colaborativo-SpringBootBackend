// src/middlewares/authMiddleware.js
// Verifica el token JWT ("Authorization: Bearer <token>") en las rutas protegidas
const jwt = require('jsonwebtoken');

const verificarToken = (req, res, next) => {
    const cabecera = req.header('Authorization') || '';
    const token = cabecera.replace(/^Bearer\s+/i, '').trim();

    if (!token) {
        return res.status(401).json({ error: 'Acceso denegado. Inicia sesión para continuar.' });
    }

    try {
        // Guardamos los datos del usuario (id, email) en la petición
        req.user = jwt.verify(token, process.env.JWT_SECRET);
        next();
    } catch (error) {
        const vencido = error.name === 'TokenExpiredError';
        res.status(401).json({
            error: vencido ? 'Tu sesión expiró. Vuelve a iniciar sesión.' : 'Sesión no válida. Vuelve a iniciar sesión.',
            codigo: vencido ? 'SESION_EXPIRADA' : 'TOKEN_INVALIDO',
        });
    }
};

module.exports = verificarToken;
