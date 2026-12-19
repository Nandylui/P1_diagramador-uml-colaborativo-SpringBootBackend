// src/server.js
// Servidor principal: API REST (Express) + colaboración en tiempo real (Socket.IO)
const express = require('express');
const cors = require('cors');
require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');

const db = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const roomRoutes = require('./routes/roomRoutes');
const aiRoutes = require('./routes/aiRoutes');
const aiChatRoutes = require('./routes/aiChatRoutes');
const xmiRoutes = require('./routes/xmiRoutes');
const { configurarColaboracion } = require('./realtime/colaboracion');
const { origenesPermitidos, cabecerasSeguridad, manejadorErrores } = require('./middlewares/seguridad');

if (!process.env.JWT_SECRET) {
    console.error('Falta JWT_SECRET en el .env: sin esa clave no se pueden firmar las sesiones.');
    process.exit(1);
}

const app = express();
const server = http.createServer(app);

// Orígenes permitidos (CORS_ORIGIN en el .env; sin definir = cualquiera, solo para desarrollo)
const origenes = origenesPermitidos();
if (origenes === '*') {
    console.warn('CORS_ORIGIN no está definido: se aceptan peticiones de cualquier origen (modo desarrollo).');
}

const io = new Server(server, {
    cors: { origin: origenes, methods: ['GET', 'POST', 'PUT', 'DELETE'] },
    maxHttpBufferSize: 5 * 1024 * 1024, // 5 MB por mensaje del socket
});
app.set('io', io);

// Detrás de un proxy (Railway, Render...) la IP real viene en X-Forwarded-For
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Middleware
app.use(cabecerasSeguridad);
app.use(cors({ origin: origenes }));
app.use(express.json({ limit: '10mb' })); // diagramas grandes

// Rutas de la API
app.use('/api/auth', authRoutes);
app.use('/api/salas', roomRoutes);
app.use('/api/ia', aiRoutes);
app.use('/api/ia/chat', aiChatRoutes);
app.use('/api/xmi', xmiRoutes);

// Verifica que el servidor y la base de datos están funcionando
app.get('/api/test', async (req, res) => {
    try {
        const result = await db.query('SELECT NOW() AS hora_actual');
        res.json({
            mensaje: '¡Servidor Backend funcionando correctamente!',
            bd: 'Conectado a PostgreSQL',
            hora: result.rows[0].hora_actual,
        });
    } catch {
        res.status(500).json({ error: 'Error conectando a la base de datos' });
    }
});

// Ruta inexistente y errores no controlados: siempre JSON
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));
app.use(manejadorErrores);

// Colaboración en tiempo real: ver src/realtime/colaboracion.js
configurarColaboracion(io);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Servidor HTTP y WebSockets corriendo en el puerto ${PORT}`);
});
