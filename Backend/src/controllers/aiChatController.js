
const db = require('../config/db');
const { generarRespuestaChat, mensajeAmigable } = require('../services/geminiService');

// Verifica que el usuario pertenezca a la sala.
// También contempla al propietario de la sala.
const verificarAccesoSala = async (userId, roomId) => {
    const resultado = await db.query(
        `SELECT r.id
         FROM rooms r
         WHERE r.id = $1
         AND (
             r.ownerid = $2
             OR EXISTS (
                 SELECT 1
                 FROM user_room ur
                 WHERE ur.room_id = r.id
                 AND ur.user_id = $2
             )
         )`,
        [roomId, userId]
    );

    return resultado.rows.length > 0;
};

// Obtener historial de conversación de una sala
const obtenerMensajes = async (req, res) => {
    try {
        const userId = req.user.id;
        const roomId = Number(req.params.roomId);

        if (!Number.isInteger(roomId) || roomId <= 0) {
            return res.status(400).json({
                message: 'Identificador de sala inválido'
            });
        }

        const tieneAcceso = await verificarAccesoSala(userId, roomId);

        if (!tieneAcceso) {
            return res.status(403).json({
                message: 'No tienes acceso a esta sala'
            });
        }

        const limiteSolicitado = Number(req.query.limit) || 50;
        const limite = Math.min(Math.max(limiteSolicitado, 1), 100);

        const resultado = await db.query(
            `SELECT
                m.id,
                m.room_id,
                m.user_id,
                m.role,
                m.sender_name,
                m.content,
                m.created_at
             FROM (
                SELECT *
                FROM ai_messages
                WHERE room_id = $1
                ORDER BY created_at DESC, id DESC
                LIMIT $2
             ) m
             ORDER BY m.created_at ASC, m.id ASC`,
            [roomId, limite]
        );

        res.status(200).json({
            roomId,
            mensajes: resultado.rows
        });

    } catch (error) {
        console.error('Error al obtener mensajes:', error);

        res.status(500).json({
            message: 'Error al recuperar la conversación'
        });
    }
};

// Guardar una pregunta realizada por un colaborador

const guardarMensaje = async (req, res) => {
    try {
        const userId = req.user.id;
        const roomId = Number(req.params.roomId);
        const { content } = req.body;

        // 1. Validar identificador de sala
        if (!Number.isInteger(roomId) || roomId <= 0) {
            return res.status(400).json({
                message: 'Identificador de sala inválido'
            });
        }

        // 2. Validar contenido
        if (typeof content !== 'string' || !content.trim()) {
            return res.status(400).json({
                message: 'El mensaje no puede estar vacío'
            });
        }

        if (content.trim().length > 5000) {
            return res.status(400).json({
                message: 'El mensaje supera el límite de 5000 caracteres'
            });
        }

        // 3. Verificar acceso a la sala
        const tieneAcceso = await verificarAccesoSala(userId, roomId);

        if (!tieneAcceso) {
            return res.status(403).json({
                message: 'No tienes acceso a esta sala'
            });
        }

        // 4. Obtener nombre del usuario
        const usuario = await db.query(
            'SELECT username FROM usuarios WHERE id = $1',
            [userId]
        );

        if (usuario.rows.length === 0) {
            return res.status(401).json({
                message: 'Usuario no encontrado'
            });
        }

        const nombreUsuario = usuario.rows[0].username;

        // 5. Recuperar historial anterior de la conversación
        const historial = await db.query(
            `SELECT role, content
             FROM ai_messages
             WHERE room_id = $1
             ORDER BY created_at DESC, id DESC
             LIMIT 10`,
            [roomId]
        );

        // Invertimos para enviar los mensajes en orden cronológico
        const mensajesAnteriores = historial.rows.reverse();

        // 6. Guardar pregunta del usuario en PostgreSQL
        const pregunta = await db.query(
            `INSERT INTO ai_messages
                (room_id, user_id, role, sender_name, content)
             VALUES ($1, $2, 'user', $3, $4)
             RETURNING *`,
            [
                roomId,
                userId,
                nombreUsuario,
                content.trim()
            ]
        );

        // 7. Preparar instrucciones y contexto para la IA
        
// 7. Obtener el diagrama UML de la sala
const resultadoDiagrama = await db.query(
    `SELECT diagrama
     FROM rooms
     WHERE id = $1`,
    [roomId]
);

if (resultadoDiagrama.rows.length === 0) {
    return res.status(404).json({
        message: 'No se encontró el diagrama de la sala'
    });
}

const diagrama = resultadoDiagrama.rows[0].diagrama;

// Convertir el diagrama a JSON para enviarlo a la IA
const contextoUML = JSON.stringify(diagrama, null, 2);

// 8. Preparar instrucciones y contexto para la IA
const mensajesIA = [
    {
        role: 'system',
        content: `
Eres un asistente experto en UML, diseño de bases de datos,
diagramas de clases y arquitectura de software.

Tu función es ayudar a los usuarios a comprender y mejorar
sus diagramas UML.

REGLAS PARA RESPONDER:

1. Responde siempre en español.
2. Explica las respuestas de manera clara, completa y didáctica.
3. No respondas con frases demasiado cortas.
4. Cuando el usuario pregunte sobre una relación UML,
   explica qué significa, cómo funciona y cuándo utilizarla.
5. Cuando propongas una modificación del diagrama,
   explica qué clases, atributos, métodos o relaciones
   deberían agregarse o modificarse.
6. Utiliza ejemplos cuando ayuden a comprender el concepto.
7. Organiza las respuestas con títulos y listas cuando sea necesario.
8. Si falta información, pregunta al usuario antes de asumir.
9. No inventes elementos que no estén presentes en el diagrama.
10. Ten en cuenta el contexto UML proporcionado en la conversación.

Procura ofrecer explicaciones completas, evitando respuestas
innecesariamente extensas.

INFORMACIÓN DEL DIAGRAMA UML ACTUAL:

El siguiente JSON contiene el diagrama UML real de la sala:

${contextoUML}
        `
    },

    ...mensajesAnteriores.map(mensaje => ({
        role: mensaje.role,
        content: mensaje.content
    })),

    {
        role: 'user',
        content: content.trim()
    }
];


        // 8. Solicitar respuesta a Gemini
        let respuestaIA;

        try {
            respuestaIA = await generarRespuestaChat(mensajesIA);
        } catch (error) {
            console.error('Error al consultar Gemini:', error.message);

            return res.status(502).json({
                message: `La pregunta se guardó, pero no fue posible obtener respuesta de la IA. ${mensajeAmigable(error)}`,
                pregunta: pregunta.rows[0]
            });
        }

        // 9. Guardar respuesta de la IA en PostgreSQL
        const respuestaGuardada = await db.query(
            `INSERT INTO ai_messages
                (room_id, user_id, role, sender_name, content)
             VALUES ($1, NULL, 'assistant', $2, $3)
             RETURNING *`,
            [
                roomId,
                'Asistente IA',
                respuestaIA
            ]
        );

        // NOTIFICAR A TODOS LOS COLABORADORES DE LA SALA
const io = req.app.get('io');

if (io) {
    io.to(String(roomId)).emit('nuevo-mensaje-chat', {
        pregunta: pregunta.rows[0],
        respuesta: respuestaGuardada.rows[0]
    });
}

        // 10. Devolver ambas respuestas
        return res.status(201).json({
            message: 'Conversación procesada correctamente',
            pregunta: pregunta.rows[0],
            respuesta: respuestaGuardada.rows[0]
        });

    } catch (error) {
        console.error('Error al procesar mensaje:', error);

        return res.status(500).json({
            message: 'Error interno al procesar la conversación'
        });
    }
};


module.exports = {
    obtenerMensajes,
    guardarMensaje
};
