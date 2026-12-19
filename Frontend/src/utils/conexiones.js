// src/utils/conexiones.js
// Puntos de conexión (handles) de las relaciones.
//
// Cada clase tiene 3 puntos por lado: "t" arriba, "b" abajo, "l" izquierda, "r" derecha,
// con ids "<lado>-s-<n>" (origen) y "<lado>-t-<n>" (destino), n = 1, 2, 3 (25%, 50%, 75%).
// Una relación sin punto de conexión (creada por la IA, importada de XMI o leída de
// una foto) se dibujaría desde el primer punto de la clase (arriba a la izquierda),
// así que aquí se eligen los lados que se miran entre las dos clases.

const ANCHO = 200;
const ALTO = 120;

const caja = (n) => ({
  x: n.position?.x ?? 0,
  y: n.position?.y ?? 0,
  w: n.width || ANCHO,
  h: n.height || ALTO,
});

const centro = (n) => {
  const c = caja(n);
  return { x: c.x + c.w / 2, y: c.y + c.h / 2 };
};

const OPUESTO = { r: "l", l: "r", t: "b", b: "t" };

// Lado de "desde" que mira hacia el punto (x, y)
export const ladoHacia = (desde, punto) => {
  const c = centro(desde);
  const { w, h } = caja(desde);
  const dx = punto.x - c.x;
  const dy = punto.y - c.y;
  // Se compara en proporción al tamaño de la clase (las clases son más anchas que altas)
  if (Math.abs(dx) / w >= Math.abs(dy) / h) return dx >= 0 ? "r" : "l";
  return dy >= 0 ? "b" : "t";
};

// Handles para una relación entre dos clases
export const handlesEntre = (origen, destino) => {
  if (origen.id === destino.id) return { sourceHandle: "r-s-1", targetHandle: "t-t-3" };
  const lado = ladoHacia(origen, centro(destino));
  return { sourceHandle: `${lado}-s-2`, targetHandle: `${OPUESTO[lado]}-t-2` };
};

// Coordenadas de un handle (igual que las calcula ReactFlow).
// Sin handle se usa el primero de la clase, que es lo que hace ReactFlow.
export const puntoHandle = (nodo, handleId, tipo) => {
  const { x, y, w, h } = caja(nodo);
  const id = handleId || (tipo === "source" ? "t-s-1" : "t-t-1");
  const [lado, , n] = String(id).split("-");
  const f = ({ 1: 0.25, 2: 0.5, 3: 0.75 })[n] ?? 0.5;
  switch (lado) {
    case "b":
      return { x: x + w * f, y: y + h };
    case "l":
      return { x, y: y + h * f };
    case "r":
      return { x: x + w, y: y + h * f };
    default:
      return { x: x + w * f, y };
  }
};

// Punto medio de la línea de una relación (donde se dibuja su etiqueta)
export const puntoMedioRelacion = (relacion, nodes) => {
  const origen = nodes.find((n) => n.id === relacion.source);
  const destino = nodes.find((n) => n.id === relacion.target);
  if (!origen || !destino) return null;
  const a = puntoHandle(origen, relacion.sourceHandle, "source");
  const b = puntoHandle(destino, relacion.targetHandle, "target");
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};

// Asigna puntos de conexión a las relaciones que no los tienen.
// Las que ya tienen (dibujadas a mano) no se tocan.
export const asignarConexiones = (edges, nodes) => {
  const porId = new Map(nodes.map((n) => [n.id, n]));
  // Primero las relaciones normales: la punteada necesita saber dónde quedó su relación
  const conHandles = edges.map((e) => {
    if (e.type === "associativeLink" || e.sourceHandle || e.targetHandle) return e;
    const origen = porId.get(e.source);
    const destino = porId.get(e.target);
    if (!origen || !destino) return e;
    return { ...e, ...handlesEntre(origen, destino) };
  });
  return conHandles.map((e) => {
    if (e.type !== "associativeLink" || e.sourceHandle) return e;
    const intermedia = porId.get(e.source);
    const relacion =
      conHandles.find((x) => x.id === e.data?.asociacionId) ||
      conHandles.find(
        (x) =>
          x.type !== "associativeLink" &&
          x.source === e.data?.originalSource &&
          x.target === e.data?.originalTarget,
      );
    const medio = relacion ? puntoMedioRelacion(relacion, nodes) : null;
    if (!intermedia || !medio) return e;
    return { ...e, sourceHandle: `${ladoHacia(intermedia, medio)}-s-2` };
  });
};
