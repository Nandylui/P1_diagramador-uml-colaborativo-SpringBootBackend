// src/utils/intermedias.js
// Lógica de las clases intermedias (clase asociativa) de las relaciones muchos a muchos.
//
// Cuando una Asociación/Agregación/Composición tiene multiplicidad "muchos" en
// ambos extremos se crea una clase intermedia con las PK de las dos clases y una
// línea punteada (edge "associativeLink") hacia la relación.
//
// El nodo intermedio guarda en data.intermedia: { asociacionId, origenId, destinoId }
// para poder actualizarlo al renombrar y borrarlo junto con la relación.

import { ladoHacia, puntoMedioRelacion } from "./conexiones";

export const RELACIONES_CON_MULTIPLICIDAD = ["Asociación", "Agregación", "Composición"];

// "<<interface>>\nPersona" -> "Persona"
export const nombreDeClase = (label) =>
  String(label || "")
    .replace(/^<<[^>]*>>\s*\n?/, "")
    .trim();

export const esMuchos = (valor) => {
  const v = String(valor || "").trim().toLowerCase();
  if (!v) return false;
  if (v.includes("*") || v.includes("n") || v.includes("m")) return true;
  const numeros = v.match(/\d+/g);
  return !!numeros && numeros.some((x) => parseInt(x, 10) > 1);
};

export const esMuchosAMuchos = (edge) =>
  !!edge &&
  edge.type !== "associativeLink" &&
  RELACIONES_CON_MULTIPLICIDAD.includes(edge.data?.label || "Asociación") &&
  esMuchos(edge.data?.fromMultiplicity) &&
  esMuchos(edge.data?.toMultiplicity);

const claveId = (nombre) =>
  String(nombre || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase() || "clase";

// Nombres de las PK que recibe la clase intermedia (únicos aunque las clases se llamen igual)
export const nombresPK = (nombreOrigen, nombreDestino) => {
  const a = claveId(nombreOrigen);
  const b = claveId(nombreDestino);
  if (a === b) return [`id_${a}_origen`, `id_${b}_destino`];
  return [`id_${a}`, `id_${b}`];
};

const atributoPK = (nombre) => `+ ${nombre}: int`;
const nombreAtributo = (attr) =>
  String(attr || "")
    .replace(/^[+\-#~]\s*/, "")
    .split(":")[0]
    .trim()
    .toLowerCase();

// Busca la línea punteada que pertenece a una relación
export const buscarEnlace = (edges, asociacion) =>
  (edges || []).find(
    (e) =>
      e.type === "associativeLink" &&
      (e.data?.asociacionId
        ? e.data.asociacionId === asociacion.id
        : e.data?.originalSource === asociacion.source &&
          e.data?.originalTarget === asociacion.target),
  );

// Posición de la clase intermedia: encima de la relación (o al costado si la relación es
// vertical), buscando un lugar libre para no quedar encima de otra clase.
const ANCHO_CLASE = 200;
const ALTO_CLASE = 160;
const MARGEN = 40;

const cajaDe = (n) => ({
  x: n.position?.x ?? 0,
  y: n.position?.y ?? 0,
  w: n.width || ANCHO_CLASE,
  h: n.height || ALTO_CLASE,
});

const estaLibre = (x, y, nodes) =>
  !nodes.some((n) => {
    const c = cajaDe(n);
    return (
      x < c.x + c.w + MARGEN &&
      c.x < x + ANCHO_CLASE + MARGEN &&
      y < c.y + c.h + MARGEN &&
      c.y < y + ALTO_CLASE + MARGEN
    );
  });

const posicionIntermedia = (origen, destino, nodes) => {
  const a = cajaDe(origen);
  const b = cajaDe(destino);
  const vertical = Math.abs(a.y - b.y) > Math.abs(a.x - b.x);

  const base = vertical
    ? { x: Math.max(a.x + a.w, b.x + b.w) + 120, y: (a.y + b.y) / 2 }
    : { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - ALTO_CLASE - MARGEN * 2 };

  if (estaLibre(base.x, base.y, nodes)) return base;

  // Se busca alrededor, primero en la misma fila/columna y luego más lejos
  const pasoX = ANCHO_CLASE + MARGEN * 2;
  const pasoY = ALTO_CLASE + MARGEN * 2;
  for (let d = 1; d <= 8; d++) {
    const candidatas = vertical
      ? [
          { x: base.x, y: base.y + pasoY * d },
          { x: base.x, y: base.y - pasoY * d },
          { x: base.x + pasoX * d, y: base.y },
        ]
      : [
          { x: base.x + pasoX * d, y: base.y },
          { x: base.x - pasoX * d, y: base.y },
          { x: base.x, y: base.y - pasoY * d },
        ];
    const libre = candidatas.find((c) => estaLibre(c.x, c.y, nodes));
    if (libre) return libre;
  }
  return base;
};

// Crea el nodo intermedio y su línea punteada para una relación N:M
export const crearIntermedia = (asociacion, nodes) => {
  const origen = nodes.find((n) => n.id === asociacion.source);
  const destino = nodes.find((n) => n.id === asociacion.target);
  if (!origen || !destino) return null;

  const nombreOrigen = nombreDeClase(origen.data?.label);
  const nombreDestino = nombreDeClase(destino.data?.label);
  const [pkOrigen, pkDestino] = nombresPK(nombreOrigen, nombreDestino);
  const sello = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const idNodo = `nodo-assoc-${sello}`;

  const nodo = {
    id: idNodo,
    type: "umlClass",
    position: posicionIntermedia(origen, destino, nodes),
    data: {
      label: `${nombreOrigen}_${nombreDestino}`,
      atributos: [atributoPK(pkOrigen), atributoPK(pkDestino)],
      metodos: [],
      intermedia: {
        asociacionId: asociacion.id,
        origenId: asociacion.source,
        destinoId: asociacion.target,
      },
    },
  };

  // La línea punteada sale del lado de la intermedia que mira hacia la relación
  const medio = puntoMedioRelacion(asociacion, nodes);
  const enlace = {
    id: `edge-assoc-${sello}`,
    source: idNodo,
    ...(medio ? { sourceHandle: `${ladoHacia(nodo, medio)}-s-2` } : {}),
    target: asociacion.target,
    type: "associativeLink",
    data: {
      asociacionId: asociacion.id,
      originalSource: asociacion.source,
      originalTarget: asociacion.target,
    },
  };

  return { nodo, enlace };
};

// Crea las intermedias que falten (por ejemplo, relaciones N:M creadas por la IA)
export const completarIntermedias = (nodes, edges) => {
  let nuevosNodos = nodes;
  let nuevasAristas = edges;
  edges.forEach((e) => {
    if (!esMuchosAMuchos(e) || buscarEnlace(nuevasAristas, e)) return;
    const creada = crearIntermedia(e, nuevosNodos);
    if (!creada) return;
    nuevosNodos = [...nuevosNodos, creada.nodo];
    nuevasAristas = [...nuevasAristas, creada.enlace];
  });
  return { nodes: nuevosNodos, edges: nuevasAristas };
};

// Al renombrar una clase se actualizan las intermedias que la usan
export const sincronizarRenombre = (nodes, edges, nodoId, nombreAnterior, nombreNuevo) => {
  if (nombreDeClase(nombreAnterior) === nombreDeClase(nombreNuevo)) return nodes;

  return nodes.map((n) => {
    const info = n.data?.intermedia;
    if (!info || (info.origenId !== nodoId && info.destinoId !== nodoId)) return n;

    const nombreActual = (id) => {
      if (id === nodoId) return nombreDeClase(nombreNuevo);
      return nombreDeClase(nodes.find((x) => x.id === id)?.data?.label);
    };
    const nombrePrevio = (id) => {
      if (id === nodoId) return nombreDeClase(nombreAnterior);
      return nombreDeClase(nodes.find((x) => x.id === id)?.data?.label);
    };

    const viejos = nombresPK(nombrePrevio(info.origenId), nombrePrevio(info.destinoId));
    const nuevos = nombresPK(nombreActual(info.origenId), nombreActual(info.destinoId));

    const atributos = (n.data.atributos || []).map((attr) => {
      const idx = viejos.indexOf(nombreAtributo(attr));
      if (idx === -1) return attr;
      const tipo = String(attr).includes(":") ? String(attr).split(":").slice(1).join(":").trim() : "int";
      return `+ ${nuevos[idx]}: ${tipo || "int"}`;
    });

    const etiquetaVieja = `${nombrePrevio(info.origenId)}_${nombrePrevio(info.destinoId)}`;
    const label =
      nombreDeClase(n.data.label) === etiquetaVieja
        ? `${nombreActual(info.origenId)}_${nombreActual(info.destinoId)}`
        : n.data.label;

    return { ...n, data: { ...n.data, label, atributos } };
  });
};

// Revisa el diagrama y devuelve { nodes, edges, cambio }:
//  - marca como intermedias las clases que tienen línea punteada (diagramas antiguos)
//  - borra la clase intermedia si se borró su relación o una de sus clases
//  - borra líneas punteadas huérfanas
export const limpiarIntermedias = (nodes, edges) => {
  let cambio = false;
  const idsNodos = new Set(nodes.map((n) => n.id));

  // 1. Completar data.intermedia en diagramas guardados con la versión anterior
  let nuevosNodos = nodes.map((n) => {
    if (n.data?.intermedia) return n;
    const enlace = edges.find((e) => e.type === "associativeLink" && e.source === n.id);
    if (!enlace || !enlace.data?.originalSource || !enlace.data?.originalTarget) return n;
    const asociacion =
      edges.find((e) => e.id === enlace.data.asociacionId) ||
      edges.find(
        (e) =>
          e.type !== "associativeLink" &&
          e.source === enlace.data.originalSource &&
          e.target === enlace.data.originalTarget,
      );
    cambio = true;
    return {
      ...n,
      data: {
        ...n.data,
        intermedia: {
          asociacionId: asociacion?.id || null,
          origenId: enlace.data.originalSource,
          destinoId: enlace.data.originalTarget,
        },
      },
    };
  });

  // 2. Intermedias cuya relación o clases ya no existen
  const aBorrar = new Set();
  nuevosNodos.forEach((n) => {
    const info = n.data?.intermedia;
    if (!info) return;
    const existeRelacion = info.asociacionId
      ? edges.some((e) => e.id === info.asociacionId)
      : edges.some(
          (e) =>
            e.type !== "associativeLink" &&
            ((e.source === info.origenId && e.target === info.destinoId) ||
              (e.source === info.destinoId && e.target === info.origenId)),
        );
    if (!existeRelacion || !idsNodos.has(info.origenId) || !idsNodos.has(info.destinoId)) {
      aBorrar.add(n.id);
    }
  });
  if (aBorrar.size > 0) {
    cambio = true;
    nuevosNodos = nuevosNodos.filter((n) => !aBorrar.has(n.id));
  }

  // 3. Líneas sin alguno de sus extremos y líneas punteadas huérfanas
  const idsFinales = new Set(nuevosNodos.map((n) => n.id));
  const nuevasAristas = edges.filter((e) => {
    let ok = idsFinales.has(e.source) && idsFinales.has(e.target);
    if (ok && e.type === "associativeLink") {
      ok = idsFinales.has(e.data?.originalSource) && idsFinales.has(e.data?.originalTarget);
    }
    if (!ok) cambio = true;
    return ok;
  });

  return { nodes: nuevosNodos, edges: nuevasAristas, cambio };
};

// Estereotipo de una clase a partir de su etiqueta: "class" | "interface" | "abstract" | "enum"
export const estereotipoDeClase = (label) => {
  const m = String(label || "").match(/^<<\s*([^>]+?)\s*>>/);
  if (!m) return "class";
  const e = m[1].toLowerCase();
  if (e.startsWith("interface")) return "interface";
  if (e.startsWith("abstract")) return "abstract";
  if (e.startsWith("enum")) return "enum";
  return "class";
};

export const ESTEREOTIPOS = {
  class: { texto: "Clase", prefijo: "" },
  abstract: { texto: "Clase abstracta", prefijo: "<<abstract>>\n" },
  interface: { texto: "Interfaz", prefijo: "<<interface>>\n" },
  enum: { texto: "Enumeración", prefijo: "<<enumeration>>\n" },
};

export const armarEtiqueta = (nombre, estereotipo) =>
  `${(ESTEREOTIPOS[estereotipo] || ESTEREOTIPOS.class).prefijo}${nombre}`;
