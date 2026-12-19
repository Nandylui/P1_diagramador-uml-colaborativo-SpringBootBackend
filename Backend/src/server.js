// src/server.js
// Servidor principal de la aplicación
const express = require('express');
const cors = require('cors');
require('dotenv').config();
const db = require('./config/db');

// Importamos las rutas
const authRoutes = require('./routes/authRoutes');
const roomRoutes = require('./routes/roomRoutes');
const aiRoutes = require('./routes/aiRoutes');
const aiChatRoutes = require('./routes/aiChatRoutes');
const xmiRoutes = require('./routes/xmiRoutes');
const { configurarColaboracion } = require('./realtime/colaboracion');

// 1. NUEVAS IMPORTACIONES PARA WEBSOCKETS
const http = require('http');
const { Server } = require('socket.io');

const app = express();

// 2. CONFIGURACIÓN DEL SERVIDOR HTTP Y SOCKET.IO
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*", // Más adelante aquí pondremos la URL de tu React
        methods: ["GET", "POST", "PUT", "DELETE"]
    }
});

// Permitir que los controladores utilicen Socket.IO
app.set('io', io);

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' })); // diagramas grandes 
// Rutas de la API
app.use('/api/auth', authRoutes);
app.use('/api/salas', roomRoutes);
app.use('/api/ia', aiRoutes);
app.use('/api/ia/chat', aiChatRoutes);
app.use('/api/xmi', xmiRoutes);

// Ruta de prueba para verificar que el servidor y la base de datos están funcionando
app.get('/api/test', async (req, res) => {
    try {
        const result = await db.query('SELECT NOW() AS hora_actual');
        res.json({
            mensaje: '¡Servidor Backend funcionando correctamente!',
            bd: 'Conectado a PostgreSQL',
            hora: result.rows[0].hora_actual
        });
    } catch (error) {
        res.status(500).json({ error: 'Error conectando a la base de datos' });
    }
});

// 3. LÓGICA DE COLABORACIÓN EN TIEMPO REAL (SOCKET.IO)
// Ver src/realtime/colaboracion.js: cambios parciales, usuarios conectados y guardado automático
configurarColaboracion(io);

// 4. ATENCIÓN: AHORA LEVANTAMOS 'server' EN LUGAR DE 'app'
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(` Servidor HTTP y WebSockets corriendo en http://localhost:${PORT}`);
});