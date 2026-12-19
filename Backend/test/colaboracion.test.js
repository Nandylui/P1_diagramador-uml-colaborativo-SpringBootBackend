// Pruebas de la colaboración en tiempo real (aplicar y validar cambios parciales)
const test = require('node:test');
const assert = require('node:assert/strict');
const { aplicarOperaciones, operacionValida } = require('../src/realtime/colaboracion');

const base = {
    nodes: [{ id: 'a', data: { label: 'A' } }, { id: 'b', data: { label: 'B' } }],
    edges: [{ id: 'e1', source: 'a', target: 'b' }],
};

test('agrega, modifica y borra nodos y relaciones', () => {
    const r = aplicarOperaciones(base, [
        { tipo: 'nodo', id: 'c', valor: { id: 'c', data: { label: 'C' } } },
        { tipo: 'nodo', id: 'a', valor: { id: 'a', data: { label: 'A2' } } },
        { tipo: 'nodo', id: 'b', valor: null },
        { tipo: 'arista', id: 'e1', valor: null },
    ]);
    assert.deepEqual(r.nodes.map((n) => n.id), ['a', 'c']);
    assert.equal(r.nodes[0].data.label, 'A2');
    assert.equal(r.edges.length, 0);
});

test('no modifica el diagrama original', () => {
    aplicarOperaciones(base, [{ tipo: 'nodo', id: 'a', valor: null }]);
    assert.equal(base.nodes.length, 2);
});

test('dos usuarios editando clases distintas no se pisan', () => {
    const r1 = aplicarOperaciones(base, [{ tipo: 'nodo', id: 'a', valor: { id: 'a', data: { label: 'De Ana' } } }]);
    const r2 = aplicarOperaciones(r1, [{ tipo: 'nodo', id: 'b', valor: { id: 'b', data: { label: 'De Beto' } } }]);
    assert.deepEqual(r2.nodes.map((n) => n.data.label), ['De Ana', 'De Beto']);
});

test('rechaza operaciones mal formadas', () => {
    assert.ok(operacionValida({ tipo: 'nodo', id: 'a', valor: { id: 'a' } }));
    assert.ok(operacionValida({ tipo: 'arista', id: 'e1', valor: null }));
    assert.ok(!operacionValida({ tipo: 'otro', id: 'a', valor: null }));
    assert.ok(!operacionValida({ tipo: 'nodo', id: 'a', valor: 'texto' }));
    assert.ok(!operacionValida({ tipo: 'nodo', id: 'a', valor: { id: 'otro' } }));
    assert.ok(!operacionValida({ tipo: 'nodo', valor: null }));
    assert.ok(!operacionValida(null));
});
