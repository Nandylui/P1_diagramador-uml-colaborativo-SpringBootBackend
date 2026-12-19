// src/utils/colaboracion.js
// Cálculo de los cambios parciales que se envían a los demás colaboradores.
// Solo se comparan los datos del diagrama (posición, contenido, tipo); la selección
// y otros estados visuales de cada usuario no se envían.

const limpiarNodo = (n) => ({
  id: n.id,
  type: n.type,
  position: n.position,
  data: n.data,
});

const limpiarArista = (e) => {
  const limpia = { id: e.id, source: e.source, target: e.target, type: e.type, data: e.data };
  if (e.sourceHandle != null) limpia.sourceHandle = e.sourceHandle;
  if (e.targetHandle != null) limpia.targetHandle = e.targetHandle;
  return limpia;
};

// Foto del diagrama: id -> JSON del elemento
export const tomarFoto = (nodes, edges) => ({
  nodes: new Map(nodes.map((n) => [n.id, JSON.stringify(limpiarNodo(n))])),
  edges: new Map(edges.map((e) => [e.id, JSON.stringify(limpiarArista(e))])),
});

// Diferencias entre la última foto enviada y el estado actual
export const calcularOperaciones = (foto, nodes, edges) => {
  const operaciones = [];
  const actual = tomarFoto(nodes, edges);

  const comparar = (tipo, antes, despues) => {
    despues.forEach((json, id) => {
      if (antes.get(id) !== json) operaciones.push({ tipo, id, valor: JSON.parse(json) });
    });
    antes.forEach((_, id) => {
      if (!despues.has(id)) operaciones.push({ tipo, id, valor: null });
    });
  };
  comparar("nodo", foto.nodes, actual.nodes);
  comparar("arista", foto.edges, actual.edges);

  return { operaciones, foto: actual };
};

// Aplica operaciones recibidas; conserva el estado visual local (selección, tamaño)
const aplicarEnLista = (lista, operaciones, tipo) => {
  let resultado = lista;
  operaciones
    .filter((op) => op.tipo === tipo)
    .forEach((op) => {
      const i = resultado.findIndex((x) => x.id === op.id);
      if (op.valor == null) {
        if (i >= 0) resultado = resultado.filter((x) => x.id !== op.id);
      } else if (i >= 0) {
        const copia = [...resultado];
        copia[i] = { ...resultado[i], ...op.valor };
        resultado = copia;
      } else {
        resultado = [...resultado, op.valor];
      }
    });
  return resultado;
};

export const aplicarOperacionesNodos = (nodes, operaciones) => aplicarEnLista(nodes, operaciones, "nodo");
export const aplicarOperacionesAristas = (edges, operaciones) => aplicarEnLista(edges, operaciones, "arista");

// Actualiza la foto con lo que llegó de otro usuario (para no reenviarlo)
export const aplicarOperacionesFoto = (foto, operaciones) => {
  const nodes = new Map(foto.nodes);
  const edges = new Map(foto.edges);
  operaciones.forEach((op) => {
    const mapa = op.tipo === "nodo" ? nodes : op.tipo === "arista" ? edges : null;
    if (!mapa) return;
    if (op.valor == null) mapa.delete(op.id);
    else {
      const limpio = op.tipo === "nodo" ? limpiarNodo(op.valor) : limpiarArista(op.valor);
      mapa.set(op.id, JSON.stringify(limpio));
    }
  });
  return { nodes, edges };
};
