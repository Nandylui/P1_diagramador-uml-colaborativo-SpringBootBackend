// src/utils/avisos.js
// Avisos dentro de la página (reemplazan a alert(), que bloquea la pantalla).
// Uso: avisar("Diagrama guardado", "exito") | avisar(err.message, "error")
// Tipos: "info" (por defecto), "exito", "error". Los muestra <Avisos /> (components/Avisos.jsx).

export const EVENTO_AVISO = "diagramador:aviso";

export const avisar = (mensaje, tipo = "info") => {
  if (!mensaje) return;
  window.dispatchEvent(
    new CustomEvent(EVENTO_AVISO, { detail: { mensaje: String(mensaje), tipo } }),
  );
};
