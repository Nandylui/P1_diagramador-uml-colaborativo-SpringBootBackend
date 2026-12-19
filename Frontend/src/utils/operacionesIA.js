// src/utils/operacionesIA.js
// Ayudas para aplicar en la pizarra las operaciones que devuelve la IA (prompt o voz):
//  - traducir referencias a clases (id real, id temporal de una clase recién creada o nombre)
//  - ubicar las clases nuevas junto a la clase con la que se relacionan, sin encimarse
//  - saber si el diagrama usa un atributo "id" en sus clases

import { nombreDeClase, estereotipoDeClase } from "./intermedias";

const ANCHO = 200;
const ALTO = 160;
const SEPARACION = 60;

// "Categoría", "categoria", "CATEGORIA " -> "categoria"
export const normalizarNombre = (texto) =>
  String(texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s_-]+/g, "")
    .toLowerCase();

// Devuelve el id real del nodo al que se refiere la IA, o null si no existe.
// La referencia puede ser el id real, un id temporal (de crear_clase) o el nombre de la clase.
export const resolverNodo = (referencia, nodos, temporales = new Map()) => {
  if (referencia == null || referencia === "") return null;
  const ref = String(referencia).trim();

  if (nodos.some((n) => n.id === ref)) return ref;
  if (temporales.has(ref)) return temporales.get(ref);

  const buscado = normalizarNombre(ref);
  if (!buscado) return null;
  if (temporales.has(buscado)) return temporales.get(buscado);

  const porNombre = nodos.filter(
    (n) => !n.data?.intermedia && normalizarNombre(nombreDeClase(n.data?.label)) === buscado
  );
  return porNombre.length > 0 ? porNombre[0].id : null;
};

const caja = (n) => ({
  x: n.position?.x ?? 0,
  y: n.position?.y ?? 0,
  w: n.width || ANCHO,
  h: n.height || ALTO,
});

const seEncima = (a, b) =>
  a.x < b.x + b.w + SEPARACION &&
  b.x < a.x + a.w + SEPARACION &&
  a.y < b.y + b.h + SEPARACION &&
  b.y < a.y + a.h + SEPARACION;

const libre = (candidata, otros) => !otros.some((o) => seEncima(candidata, caja(o)));

// Posición libre para una clase nueva.
// Con "vecino" se prueba alrededor de esa clase (abajo, derecha, izquierda, arriba, y más lejos);
// sin vecino se coloca a la derecha del diagrama, a la altura de la primera fila.
export const posicionLibre = (nodos, vecino = null) => {
  if (nodos.length === 0) return { x: 200, y: 100 };

  if (vecino) {
    const v = caja(vecino);
    const pasoX = v.w + SEPARACION * 2;
    const pasoY = v.h + SEPARACION * 2;
    for (let distancia = 1; distancia <= 6; distancia++) {
      const candidatas = [
        { x: v.x, y: v.y + pasoY * distancia },
        { x: v.x + pasoX * distancia, y: v.y },
        { x: v.x - pasoX * distancia, y: v.y },
        { x: v.x, y: v.y - pasoY * distancia },
        { x: v.x + pasoX * distancia, y: v.y + pasoY * distancia },
        { x: v.x - pasoX * distancia, y: v.y + pasoY * distancia },
      ];
      for (const c of candidatas) {
        const pos = { x: c.x, y: c.y, w: ANCHO, h: ALTO };
        if (libre(pos, nodos)) return { x: c.x, y: c.y };
      }
    }
  }

  // A la derecha de todo el diagrama
  const cajas = nodos.map(caja);
  const derecha = Math.max(...cajas.map((c) => c.x + c.w));
  const arriba = Math.min(...cajas.map((c) => c.y));
  let pos = { x: derecha + SEPARACION * 2, y: arriba, w: ANCHO, h: ALTO };
  while (!libre(pos, nodos)) pos = { ...pos, y: pos.y + ALTO + SEPARACION };
  return { x: pos.x, y: pos.y };
};

const ES_ID = /^\s*[+\-#~]?\s*id\s*:/i;

// true si la mayoría de las clases normales del diagrama tienen un atributo "id"
export const diagramaUsaId = (nodos) => {
  const clases = nodos.filter(
    (n) =>
      n.type === "umlClass" &&
      !n.data?.intermedia &&
      ["class", "abstract"].includes(estereotipoDeClase(n.data?.label))
  );
  if (clases.length === 0) return false;
  const conId = clases.filter((n) => (n.data?.atributos || []).some((a) => ES_ID.test(a)));
  return conId.length * 2 > clases.length;
};

// Tipo del atributo id que ya usa el diagrama (por ejemplo "Integer" o "int")
export const tipoIdDelDiagrama = (nodos) => {
  for (const n of nodos) {
    const attr = (n.data?.atributos || []).find((a) => ES_ID.test(a));
    if (attr) {
      const tipo = attr.split(":").slice(1).join(":").trim();
      if (tipo) return tipo;
    }
  }
  return "Integer";
};

export const tieneId = (atributos) => (atributos || []).some((a) => ES_ID.test(a));
