// src/utils/historial.js
// Deshacer / rehacer para la pizarra.
// Guarda "fotos" del diagrama cuando deja de cambiar por un momento (así arrastrar
// una clase cuenta como un solo paso). Al deshacer se restauran nodos y relaciones;
// la colaboración envía ese cambio a los demás como cualquier otra edición.
import { useCallback, useEffect, useRef, useState } from "react";

const MAX_PASOS = 50;
const ESPERA_MS = 400;

// Solo lo que forma parte del diagrama (no la selección ni el tamaño medido)
const clave = (nodes, edges) =>
  JSON.stringify([
    nodes.map((n) => [n.id, n.type, n.position, n.data]),
    edges.map((e) => [e.id, e.source, e.target, e.sourceHandle, e.targetHandle, e.type, e.data]),
  ]);

export function useHistorial(nodes, edges, setNodes, setEdges, activo) {
  const pasadoRef = useRef([]);
  const futuroRef = useRef([]);
  const actualRef = useRef(null); // { nodes, edges, clave }
  const temporizadorRef = useRef(null);
  const [conteo, setConteo] = useState({ pasado: 0, futuro: 0 });
  const refrescar = useCallback(
    () => setConteo({ pasado: pasadoRef.current.length, futuro: futuroRef.current.length }),
    [],
  );

  // Registra el estado actual si cambió respecto al último guardado
  const registrar = useCallback((n, e) => {
    const k = clave(n, e);
    if (!actualRef.current) {
      actualRef.current = { nodes: n, edges: e, clave: k };
      return;
    }
    if (actualRef.current.clave === k) return;
    pasadoRef.current = [...pasadoRef.current, actualRef.current].slice(-MAX_PASOS);
    futuroRef.current = [];
    actualRef.current = { nodes: n, edges: e, clave: k };
    refrescar();
  }, [refrescar]);

  useEffect(() => {
    if (!activo) return;
    clearTimeout(temporizadorRef.current);
    temporizadorRef.current = setTimeout(() => registrar(nodes, edges), ESPERA_MS);
    return () => clearTimeout(temporizadorRef.current);
  }, [nodes, edges, activo, registrar]);

  const restaurar = useCallback(
    (estado) => {
      actualRef.current = estado;
      setNodes(estado.nodes);
      setEdges(estado.edges);
      refrescar();
    },
    [setNodes, setEdges, refrescar],
  );

  const deshacer = useCallback(() => {
    // Si hay un cambio reciente aún sin registrar, primero se registra
    clearTimeout(temporizadorRef.current);
    registrar(nodes, edges);
    const anterior = pasadoRef.current[pasadoRef.current.length - 1];
    if (!anterior) return false;
    pasadoRef.current = pasadoRef.current.slice(0, -1);
    futuroRef.current = [...futuroRef.current, actualRef.current];
    restaurar(anterior);
    return true;
  }, [nodes, edges, registrar, restaurar]);

  const rehacer = useCallback(() => {
    clearTimeout(temporizadorRef.current);
    registrar(nodes, edges);
    const siguiente = futuroRef.current[futuroRef.current.length - 1];
    if (!siguiente) return false;
    futuroRef.current = futuroRef.current.slice(0, -1);
    pasadoRef.current = [...pasadoRef.current, actualRef.current];
    restaurar(siguiente);
    return true;
  }, [nodes, edges, registrar, restaurar]);

  return {
    deshacer,
    rehacer,
    puedeDeshacer: conteo.pasado > 0,
    puedeRehacer: conteo.futuro > 0,
  };
}
