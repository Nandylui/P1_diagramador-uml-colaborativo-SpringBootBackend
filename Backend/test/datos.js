// Diagrama de ejemplo usado por las pruebas
const nodo = (id, label, atributos = [], x = 0) => ({
    id,
    type: 'umlClass',
    position: { x, y: 0 },
    data: { label, atributos, metodos: [] },
});

const arista = (id, source, target, label, fromMultiplicity = '1', toMultiplicity = '1') => ({
    id,
    source,
    target,
    type: 'umlEdge',
    data: { label, fromMultiplicity, toMultiplicity },
});

const diagramaEjemplo = () => ({
    nodes: [
        nodo('n1', '<<abstract>>\nPersona', ['- nombre: String'], 0),
        nodo('n2', 'Cliente', ['- email: String', '- edad: int'], 300),
        nodo('n3', 'Pedido', ['- fecha: Date', '- total: double', '- estado: EstadoPedido'], 600),
        nodo('n4', '<<enumeration>>\nEstadoPedido', ['PENDIENTE', 'ENTREGADO'], 900),
    ],
    edges: [
        arista('e1', 'n2', 'n1', 'Generalización'),
        arista('e2', 'n2', 'n3', 'Asociación', '1', '*'),
    ],
});

module.exports = { diagramaEjemplo, nodo, arista };
