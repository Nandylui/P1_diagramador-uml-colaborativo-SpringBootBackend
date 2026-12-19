// src/middlewares/seguridad.js
// Medidas de seguridad sin dependencias externas:
//  - origenesPermitidos(): lista de orígenes para CORS (variable CORS_ORIGIN)
//  - cabecerasSeguridad: cabeceras HTTP básicas contra clickjacking y sniffing
//  - limitarIntentos(): límite de peticiones por IP (frena ataques de fuerza bruta)
//  - manejadorErrores: respuesta JSON clara para archivos grandes y errores no previstos

const multer = require('multer');

// CORS_ORIGIN=http://localhost:5173,https://mi-front.up.railway.app
// Si no se define (desarrollo) se acepta cualquier origen.
const origenesPermitidos = () => {
    const lista = (process.env.CORS_ORIGIN || '')
        .split(',')
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter(Boolean);
    return lista.length ? lista : '*';
};

const cabecerasSeguridad = (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.removeHeader('X-Powered-By');
    next();
};

// Ventana fija en memoria: suficiente para un solo servidor.
const limitarIntentos = ({ ventanaMs = 15 * 60 * 1000, maximo = 10, mensaje } = {}) => {
    const registros = new Map(); // ip -> { cantidad, inicio }

    const limpieza = setInterval(() => {
        const ahora = Date.now();
        registros.forEach((r, ip) => {
            if (ahora - r.inicio > ventanaMs) registros.delete(ip);
        });
    }, ventanaMs);
    limpieza.unref();

    return (req, res, next) => {
        const ip = req.ip || req.socket?.remoteAddress || 'desconocida';
        const ahora = Date.now();
        let r = registros.get(ip);
        if (!r || ahora - r.inicio > ventanaMs) {
            r = { cantidad: 0, inicio: ahora };
            registros.set(ip, r);
        }
        r.cantidad += 1;
        if (r.cantidad > maximo) {
            const segundos = Math.ceil((r.inicio + ventanaMs - ahora) / 1000);
            res.setHeader('Retry-After', String(segundos));
            return res.status(429).json({
                error: mensaje || `Demasiados intentos. Espera ${Math.ceil(segundos / 60)} minuto(s) e inténtalo de nuevo.`,
            });
        }
        next();
    };
};

// eslint-disable-next-line no-unused-vars
const manejadorErrores = (err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ error: 'El archivo es demasiado grande.' });
        }
        return res.status(400).json({ error: 'No se pudo leer el archivo subido.' });
    }
    if (err?.status === 400 && err?.mensajeUsuario) {
        return res.status(400).json({ error: err.mensajeUsuario });
    }
    if (err?.type === 'entity.too.large') {
        return res.status(413).json({ error: 'El diagrama es demasiado grande.' });
    }
    if (err?.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'El cuerpo de la petición no es un JSON válido.' });
    }
    console.error('Error no controlado:', err);
    if (res.headersSent) return;
    res.status(500).json({ error: 'Error interno del servidor' });
};

// Error de validación de archivos (lo transforma manejadorErrores en un 400 legible)
const errorArchivo = (mensajeUsuario) => Object.assign(new Error(mensajeUsuario), { status: 400, mensajeUsuario });

module.exports = { origenesPermitidos, cabecerasSeguridad, limitarIntentos, manejadorErrores, errorArchivo };
