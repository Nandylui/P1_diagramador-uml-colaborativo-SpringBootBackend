// Pruebas del modelo común, del generador Spring Boot y del XMI (ida y vuelta)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { construirModelo } = require('../src/generators/modelo');
const { generarSpring } = require('../src/generators/springGenerator');
const { exportarXMI, importarXMI } = require('../src/controllers/xmiController');
const { diagramaEjemplo } = require('./datos');

test('el modelo reconoce clases, abstracta, enumeración, herencia y relación 1:N', () => {
    const { nodes, edges } = diagramaEjemplo();
    const modelo = construirModelo(nodes, edges);
    const porNombre = Object.fromEntries(modelo.entidades.map((e) => [e.javaName, e]));
    assert.ok(porNombre.Persona && porNombre.Cliente && porNombre.Pedido);
    assert.equal(porNombre.Persona.estereotipo, 'abstract');
    assert.equal(modelo.enums.length, 1);
    assert.equal(porNombre.Cliente.padreId, 'n1');
    const relacionesPedido = porNombre.Pedido.relaciones.length + porNombre.Cliente.relaciones.length;
    assert.equal(relacionesPedido, 1);
});

test('genera el proyecto Spring Boot con login y token con vencimiento', async () => {
    const { nodes, edges } = diagramaEjemplo();
    const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'spring-prueba-'));
    try {
        await generarSpring(construirModelo(nodes, edges), 'tienda', carpeta);
        const archivos = [];
        const recorrer = (d) =>
            fs.readdirSync(d, { withFileTypes: true }).forEach((f) =>
                f.isDirectory() ? recorrer(path.join(d, f.name)) : archivos.push(path.join(d, f.name)),
            );
        recorrer(carpeta);
        const buscar = (nombre) => archivos.find((a) => a.endsWith(nombre));
        for (const nombre of ['pom.xml', 'Cliente.java', 'Pedido.java', 'EstadoPedido.java', 'AuthController.java', 'README.md']) {
            assert.ok(buscar(nombre), `falta ${nombre}`);
        }
        assert.match(fs.readFileSync(buscar('AppUser.java'), 'utf8'), /tokenVigente/);
        assert.match(fs.readFileSync(buscar('application.properties'), 'utf8'), /app\.auth\.token-horas/);
    } finally {
        fs.rmSync(carpeta, { recursive: true, force: true });
    }
});

test('XMI: exportar y volver a importar devuelve las mismas clases y relaciones', async () => {
    const { nodes, edges } = diagramaEjemplo();
    let xml = '';
    const resExport = {
        setHeader() {},
        status() { return this; },
        send(x) { xml = x; return this; },
        json(x) { throw new Error(JSON.stringify(x)); },
    };
    await exportarXMI({ body: { nodes, edges } }, resExport);
    assert.match(xml, /<xmi:XMI|XMI/);

    let importado = null;
    const resImport = {
        status() { return this; },
        json(x) { importado = x; return this; },
    };
    await importarXMI({ file: { buffer: Buffer.from(xml, 'utf8'), originalname: 'd.xmi' } }, resImport);
    assert.ok(importado?.diagrama, JSON.stringify(importado));
    const nombres = (lista) => lista.map((n) => n.data.label.split('\n').pop()).sort();
    assert.deepEqual(nombres(importado.diagrama.nodes), nombres(nodes));
    const tipos = importado.diagrama.edges.map((e) => e.data?.label).sort();
    assert.deepEqual(tipos, ['Asociación', 'Generalización']);
});
