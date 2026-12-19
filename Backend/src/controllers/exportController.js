// src/controllers/exportController.js
// Controlador para exportar diagramas UML a un proyecto Spring Boot y a una app Flutter

const db = require('../config/db');
const archiver = require('archiver');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');

const { construirModelo } = require('../generators/modelo');
const { generarSpring, nombreProyecto } = require('../generators/springGenerator');
const { generarFlutter } = require('../generators/flutterGenerator');
const { obtenerDiagramaEnMemoria } = require('../realtime/colaboracion');

// Función para obtener el ID del usuario desde la solicitud
const getUserId = (req) => {
    return req.user?.id || req.usuario?.id || req.user?.id_usuario || req.usuario?.id_usuario;
};

// Envía una carpeta como .zip y la borra al terminar
const enviarZip = (res, carpeta, nombreZip) => new Promise((resolve, reject) => {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename=${nombreZip}`);
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.on('error', (err) => {
        if (!res.headersSent) res.status(500).json({ error: 'Error al comprimir' });
        reject(err);
    });
    res.on('close', () => fs.remove(carpeta).catch(console.error));
    archive.on('end', resolve);
    archive.pipe(res);
    archive.directory(carpeta, false);
    archive.finalize();
});

// ============================================================================
// FUNCIÓN COMPARTIDA: genera el proyecto ("spring" o "flutter") y lo envía
// ============================================================================
const generarYEnviar = async (tipo, nodes, edges, projectName, res) => {
    const modelo = construirModelo(nodes, edges);
    const instanciables = modelo.entidades.filter((e) => e.estereotipo !== 'abstract');

    if (instanciables.length === 0) {
        return res.status(400).json({ error: 'No hay clases válidas para exportar en el diagrama' });
    }

    const nombre = nombreProyecto(projectName);
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), `${tipo}-${nombre}-`));
    try {
        if (tipo === 'flutter') {
            const { carpeta } = await generarFlutter(modelo, nombre, tmpRoot);
            return await enviarZip(res, tmpRoot, `${carpeta}.zip`);
        }
        await generarSpring(modelo, nombre, tmpRoot);
        return await enviarZip(res, tmpRoot, `${nombre}.zip`);
    } catch (error) {
        console.error(`Error al generar ${tipo}:`, error);
        fs.remove(tmpRoot).catch(() => {});
        if (!res.headersSent) {
            res.status(500).json({ error: `Error al generar el proyecto ${tipo}`, detalle: error.message });
        }
    }
};

// Lee el diagrama de una sala verificando que el usuario tenga acceso
const leerDiagramaSala = async (req, res) => {
    const { id } = req.params;
    const userId = getUserId(req);

    const salaQuery = await db.query(
        `SELECT r.diagrama, r.name
         FROM rooms r
         WHERE r.id = $1 AND (r.ownerid = $2 OR r.id IN (SELECT room_id FROM user_room WHERE user_id = $2))`,
        [id, userId]
    );

    if (salaQuery.rows.length === 0) {
        res.status(403).json({ error: 'No tienes acceso a esta sala o no existe' });
        return null;
    }

    // Si la sala está abierta se usa el estado más reciente (aún no guardado en la BD)
    const diagramaJson = obtenerDiagramaEnMemoria(id) || salaQuery.rows[0].diagrama;
    if (!diagramaJson || !diagramaJson.nodes || diagramaJson.nodes.length === 0) {
        res.status(400).json({ error: 'El diagrama está vacío o no contiene clases válidas' });
        return null;
    }

    return { diagrama: diagramaJson, nombre: salaQuery.rows[0].name || 'proyecto_generado' };
};

// ============================================================================
// 1. EXPORTACIÓN DESDE SALAS (BD)
// ============================================================================
const exportarDesdeSala = (tipo) => async (req, res) => {
    try {
        const datos = await leerDiagramaSala(req, res);
        if (!datos) return;
        await generarYEnviar(tipo, datos.diagrama.nodes, datos.diagrama.edges || [], datos.nombre, res);
    } catch (error) {
        console.error(error);
        if (!res.headersSent) res.status(500).json({ error: 'Error interno de BD' });
    }
};

// ============================================================================
// 2. EXPORTACIÓN DIRECTA DESDE EL LIENZO (LOCAL / INDIVIDUAL)
// ============================================================================
const exportarDesdeLienzo = (tipo) => async (req, res) => {
    try {
        const { nodes, edges, nombre } = req.body;

        if (!nodes || nodes.length === 0) {
            return res.status(400).json({ error: 'El diagrama está vacío o no contiene clases válidas' });
        }

        await generarYEnviar(tipo, nodes, edges || [], nombre || 'proyecto_local', res);
    } catch (error) {
        console.error(error);
        if (!res.headersSent) res.status(500).json({ error: 'Error interno en exportación local' });
    }
};

const exportarASpringBoot = exportarDesdeSala('spring');
const exportarASpringBootLocal = exportarDesdeLienzo('spring');
const exportarAFlutter = exportarDesdeSala('flutter');
const exportarAFlutterLocal = exportarDesdeLienzo('flutter');

module.exports = { exportarASpringBoot, exportarASpringBootLocal, exportarAFlutter, exportarAFlutterLocal };
