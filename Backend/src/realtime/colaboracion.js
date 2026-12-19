// src/realtime/colaboracion.js
// Colaboración en tiempo real con Socket.IO.
//
//  - Cada cliente envía SOLO los cambios ("operaciones") de los nodos y relaciones
//    que tocó, no el diagrama completo. Así dos personas pueden editar clases
//    distintas al mismo tiempo sin pisarse.
//  - El servidor mantiene en memoria el diagrama de cada sala, aplica las
//    operaciones y lo guarda en PostgreSQL agrupando los cambios (cada 1.5 s).
//  - El socket exige el token JWT y que el usuario pertenezca a la sala.
//  - Se informa a todos quién está conectado en la sala.

const jwt = require('jsonwebtoken');
const db = require('../config/db');

const ESPERA_GUARDADO_MS = 1500;

// salaId -> { diagrama, cargado, temporizador, usuarios: Map<socketId, usuario> }
const salas = new Map();

const obtenerSala = (salaId) => {
    if (!salas.has(salaId)) {
        salas.set(salaId, { diagrama: null, temporizador: null, usuarios: new Map(), cargando: null });
    }
    return salas.get(salaId);
};

// Aplica una lista de operaciones a un diagrama { nodes, edges } (sin mutarlo)
const aplicarOperaciones = (diagrama, operaciones) => {
    const nodes = [...(diagrama?.nodes || [])];
    const edges = [...(diagrama?.edges || [])];
    (operaciones || []).forEach((op) => {
        if (!op || !op.tipo) return;
        if (op.tipo === 'nodo') {
            const i = nodes.findIndex((n) => n.id === op.id);
            if (op.valor == null) {
                if (i >= 0) nodes.splice(i, 1);
            } else if (i >= 0) nodes[i] = op.valor;
            else nodes.push(op.valor);
        } else if (op.tipo === 'arista') {
            const i = edges.findIndex((e) => e.id === op.id);
            if (op.valor == null) {
                if (i >= 0) edges.splice(i, 1);
            } else if (i >= 0) edges[i] = op.valor;
            else edges.push(op.valor);
        }
    });
    return { nodes, edges };
};

// Solo se aceptan operaciones bien formadas: { tipo: 'nodo'|'arista', id, valor: objeto|null }
const MAX_OPERACIONES = 2000;
const operacionValida = (op) =>
    op &&
    (op.tipo === 'nodo' || op.tipo === 'arista') &&
    (typeof op.id === 'string' || typeof op.id === 'number') &&
    String(op.id).length > 0 &&
    (op.valor === null ||
        (typeof op.valor === 'object' && !Array.isArray(op.valor) && String(op.valor.id) === String(op.id)));

const tieneAcceso = async (userId, salaId) => {
    const r = await db.query(
        `SELECT 1 FROM rooms WHERE id = $1 AND (ownerid = $2 OR id IN (SELECT room_id FROM user_room WHERE user_id = $2))`,
        [salaId, userId]
    );
    return r.rows.length > 0;
};

const cargarDiagrama = async (salaId) => {
    const sala = obtenerSala(salaId);
    if (sala.diagrama) return sala.diagrama;
    if (!sala.cargando) {
        sala.cargando = db
            .query('SELECT diagrama FROM rooms WHERE id = $1', [salaId])
            .then((r) => {
                const d = r.rows[0]?.diagrama || {};
                sala.diagrama = { nodes: d.nodes || [], edges: d.edges || [] };
                return sala.diagrama;
            })
            .finally(() => {
                sala.cargando = null;
            });
    }
    return sala.cargando;
};

const guardarAhora = async (salaId) => {
    const sala = salas.get(salaId);
    if (!sala || !sala.diagrama) return;
    clearTimeout(sala.temporizador);
    sala.temporizador = null;
    try {
        await db.query('UPDATE rooms SET diagrama = $1 WHERE id = $2', [sala.diagrama, salaId]);
    } catch (error) {
        console.error(`Error al guardar el diagrama de la sala ${salaId}:`, error.message);
    }
};

const programarGuardado = (salaId) => {
    const sala = obtenerSala(salaId);
    clearTimeout(sala.temporizador);
    sala.temporizador = setTimeout(() => guardarAhora(salaId), ESPERA_GUARDADO_MS);
};

const listaUsuarios = (salaId) => {
    const sala = salas.get(salaId);
    if (!sala) return [];
    // Un usuario con varias pestañas aparece una sola vez
    const unicos = new Map();
    sala.usuarios.forEach((u) => unicos.set(u.id, u));
    return [...unicos.values()];
};

const configurarColaboracion = (io) => {
    // Autenticación del socket con el mismo JWT de la API
    io.use(async (socket, next) => {
        try {
            const token = String(socket.handshake.auth?.token || '').replace('Bearer ', '');
            if (!token) return next(new Error('No autorizado'));
            const usuario = jwt.verify(token, process.env.JWT_SECRET);
            let nombre = usuario.email;
            try {
                const r = await db.query('SELECT username FROM usuarios WHERE id = $1', [usuario.id]);
                if (r.rows[0]?.username) nombre = r.rows[0].username;
            } catch {
                // si falla la consulta se usa el email
            }
            socket.data.usuario = { id: usuario.id, nombre };
            next();
        } catch {
            next(new Error('No autorizado'));
        }
    });

    io.on('connection', (socket) => {
        const usuario = socket.data.usuario;
        const salasDelSocket = new Set();

        // A. Entrar a la pizarra: devuelve el diagrama actual (memoria o BD)
        socket.on('unirse-pizarra', async (salaIdCrudo, responder) => {
            const salaId = String(salaIdCrudo);
            const ack = typeof responder === 'function' ? responder : () => {};
            try {
                if (!(await tieneAcceso(usuario.id, salaId))) {
                    return ack({ ok: false, error: 'No tienes acceso a esta sala' });
                }
                const diagrama = await cargarDiagrama(salaId);
                socket.join(salaId);
                salasDelSocket.add(salaId);
                obtenerSala(salaId).usuarios.set(socket.id, usuario);
                io.to(salaId).emit('usuarios-sala', listaUsuarios(salaId));
                ack({ ok: true, diagrama });
            } catch (error) {
                console.error('Error al unirse a la pizarra:', error.message);
                ack({ ok: false, error: 'No se pudo cargar la sala' });
            }
        });

        // B. Cambios parciales: solo los nodos/relaciones modificados
        socket.on('cambios-diagrama', ({ salaId: salaIdCrudo, operaciones } = {}) => {
            const salaId = String(salaIdCrudo);
            if (!salasDelSocket.has(salaId) || !Array.isArray(operaciones) || operaciones.length === 0) return;
            if (operaciones.length > MAX_OPERACIONES || !operaciones.every(operacionValida)) {
                console.warn(`Cambios rechazados en la sala ${salaId}: operaciones mal formadas`);
                return;
            }
            const sala = obtenerSala(salaId);
            sala.diagrama = aplicarOperaciones(sala.diagrama, operaciones);
            socket.to(salaId).emit('cambios-diagrama', { operaciones, autor: usuario });
            programarGuardado(salaId);
        });

        const salir = (salaId) => {
            const sala = salas.get(salaId);
            if (!sala) return;
            sala.usuarios.delete(socket.id);
            socket.leave(salaId);
            salasDelSocket.delete(salaId);
            io.to(salaId).emit('usuarios-sala', listaUsuarios(salaId));
            if (sala.usuarios.size === 0) {
                // Último usuario: se guarda enseguida y se libera la memoria
                guardarAhora(salaId).finally(() => {
                    const actual = salas.get(salaId);
                    if (actual && actual.usuarios.size === 0) salas.delete(salaId);
                });
            }
        };

        socket.on('salir-pizarra', (salaId) => salir(String(salaId)));
        socket.on('disconnect', () => [...salasDelSocket].forEach(salir));
    });
};

// Para el guardado manual (PUT /api/salas/:id/diagrama): actualiza también la memoria
const actualizarDiagramaEnMemoria = (salaId, diagrama) => {
    const sala = salas.get(String(salaId));
    if (sala && diagrama) sala.diagrama = { nodes: diagrama.nodes || [], edges: diagrama.edges || [] };
};

const obtenerDiagramaEnMemoria = (salaId) => salas.get(String(salaId))?.diagrama || null;

module.exports = { configurarColaboracion, aplicarOperaciones, operacionValida, actualizarDiagramaEnMemoria, obtenerDiagramaEnMemoria };
