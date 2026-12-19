// src/utils/imagen.js
// Convierte la respuesta de la IA (diagrama leído de una foto) en nodos y aristas
// de React Flow, respetando la distribución de las clases en la imagen.

const ESCALA_X = 1.8; // la IA devuelve posiciones de 0 a 1000
const ESCALA_Y = 1.5;
const ANCHO = 240;
const SEPARACION = 30;

export const etiquetaConEstereotipo = (nombre, estereotipo) => {
  const e = String(estereotipo || "class").toLowerCase();
  if (e.startsWith("interface")) return `<<interface>>\n${nombre}`;
  if (e.startsWith("abstract")) return `<<abstract>>\n${nombre}`;
  if (e.startsWith("enum")) return `<<enumeration>>\n${nombre}`;
  return nombre;
};

export const etiquetaRelacion = (tipo) => {
  const t = String(tipo || "").toLowerCase();
  if (t.includes("depend")) return "Dependencia";
  if (t.includes("inherit") || t.includes("generaliz") || t.includes("herencia")) return "Generalización";
  if (t.includes("realiz") || t.includes("implement")) return "Realización";
  if (t.includes("aggreg") || t.includes("agreg")) return "Agregación";
  if (t.includes("compos")) return "Composición";
  return "Asociación";
};

const altoEstimado = (data) =>
  70 + 20 * ((data.atributos || []).length + (data.metodos || []).length);

const seSolapan = (a, b) =>
  a.x < b.x + b.w + SEPARACION &&
  b.x < a.x + a.w + SEPARACION &&
  a.y < b.y + b.h + SEPARACION &&
  b.y < a.y + a.h + SEPARACION;

// desplazamiento: { x, y } que se suma a todas las posiciones (para no tapar lo existente)
export const diagramaDesdeImagen = (diagrama, desplazamiento = { x: 0, y: 0 }) => {
  const sello = Date.now();
  const clases = Array.isArray(diagrama?.clases) ? diagrama.clases : [];
  const relaciones = Array.isArray(diagrama?.relaciones) ? diagrama.relaciones : [];

  // 1. Nodos en la posición de la imagen
  const nodos = clases.map((clase, i) => {
    const data = {
      label: etiquetaConEstereotipo(clase.nombre, clase.estereotipo),
      atributos: clase.atributos || [],
      metodos: clase.metodos || [],
    };
    const tienePos = Number.isFinite(clase.x) && Number.isFinite(clase.y);
    const position = tienePos
      ? { x: Math.round(clase.x * ESCALA_X), y: Math.round(clase.y * ESCALA_Y) }
      : { x: (i % 4) * 320, y: Math.floor(i / 4) * 300 };
    return {
      id: `img-${sello}-${i}`,
      type: "umlClass",
      position,
      data,
      _clave: String(clase.id ?? i),
      _nombre: String(clase.nombre || "").toLowerCase(),
    };
  });

  // 2. Evitar que las cajas queden encimadas (se empuja hacia abajo la que choca)
  const colocadas = [];
  [...nodos]
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    .forEach((n) => {
      const caja = { x: n.position.x, y: n.position.y, w: ANCHO, h: altoEstimado(n.data) };
      let intentos = 0;
      while (colocadas.some((c) => seSolapan(caja, c)) && intentos < 200) {
        caja.y += 20;
        intentos++;
      }
      n.position = { x: caja.x, y: caja.y };
      colocadas.push(caja);
    });

  nodos.forEach((n) => {
    n.position = {
      x: n.position.x + (desplazamiento.x || 0),
      y: n.position.y + (desplazamiento.y || 0),
    };
  });

  // Busca una clase por el id que dio la IA o, si no, por su nombre
  const buscar = (ref) => {
    const r = String(ref ?? "");
    return (
      nodos.find((n) => n._clave === r) ||
      nodos.find((n) => n._nombre === r.toLowerCase())
    );
  };

  // 3. Relaciones (y clases asociativas)
  const aristas = [];
  relaciones.forEach((rel, i) => {
    const origen = buscar(rel.from);
    const destino = buscar(rel.to);
    if (!origen || !destino) return;
    const edgeId = `edge-img-${sello}-${i}`;
    const label = etiquetaRelacion(rel.type);
    const conMultiplicidad = ["Asociación", "Agregación", "Composición"].includes(label);
    aristas.push({
      id: edgeId,
      source: origen.id,
      target: destino.id,
      type: "umlEdge",
      data: {
        label,
        fromMultiplicity: conMultiplicidad ? String(rel.fromMultiplicity || "") : "",
        toMultiplicity: conMultiplicidad ? String(rel.toMultiplicity || "") : "",
        fromRole: conMultiplicidad ? String(rel.fromRole || "") : "",
        toRole: conMultiplicidad ? String(rel.toRole || "") : "",
      },
    });

    const asociativa = rel.claseAsociativa ? buscar(rel.claseAsociativa) : null;
    if (asociativa && conMultiplicidad && asociativa !== origen && asociativa !== destino) {
      asociativa.data.intermedia = {
        asociacionId: edgeId,
        origenId: origen.id,
        destinoId: destino.id,
      };
      aristas.push({
        id: `edge-assoc-img-${sello}-${i}`,
        source: asociativa.id,
        target: destino.id,
        type: "associativeLink",
        data: {
          asociacionId: edgeId,
          originalSource: origen.id,
          originalTarget: destino.id,
        },
      });
    }
  });

  const limpiar = ({ _clave, _nombre, ...n }) => {
    void _clave;
    void _nombre;
    return n;
  };
  return { nodes: nodos.map(limpiar), edges: aristas };
};
