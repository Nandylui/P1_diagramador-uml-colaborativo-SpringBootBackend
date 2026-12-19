// src/components/Avisos.jsx
// Muestra los avisos enviados con avisar() en una esquina de la pantalla.
// Se cierran solos (o tocando la X) y no bloquean el trabajo.
import { useEffect, useState } from "react";
import { X, CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { EVENTO_AVISO } from "../utils/avisos";

const ESTILOS = {
  info: { caja: "bg-slate-800 text-white", Icono: Info },
  exito: { caja: "bg-emerald-600 text-white", Icono: CheckCircle2 },
  error: { caja: "bg-red-600 text-white", Icono: AlertTriangle },
};

let siguienteId = 1;

export default function Avisos() {
  const [avisos, setAvisos] = useState([]);

  useEffect(() => {
    const temporizadores = new Set();
    const recibir = (evento) => {
      const { mensaje, tipo } = evento.detail || {};
      const id = siguienteId++;
      setAvisos((lista) => [...lista.slice(-3), { id, mensaje, tipo: ESTILOS[tipo] ? tipo : "info" }]);
      const t = setTimeout(() => {
        setAvisos((lista) => lista.filter((a) => a.id !== id));
        temporizadores.delete(t);
      }, tipo === "error" ? 8000 : 5000);
      temporizadores.add(t);
    };
    window.addEventListener(EVENTO_AVISO, recibir);
    return () => {
      window.removeEventListener(EVENTO_AVISO, recibir);
      temporizadores.forEach(clearTimeout);
    };
  }, []);

  const cerrar = (id) => setAvisos((lista) => lista.filter((a) => a.id !== id));

  if (avisos.length === 0) return null;

  return (
    <div
      className="fixed z-[100] bottom-4 left-4 right-4 sm:left-auto sm:w-96 flex flex-col gap-2 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {avisos.map(({ id, mensaje, tipo }) => {
        const { caja, Icono } = ESTILOS[tipo];
        return (
          <div
            key={id}
            className={`${caja} pointer-events-auto rounded-lg shadow-xl px-4 py-3 flex items-start gap-3 text-sm`}
          >
            <Icono className="w-5 h-5 shrink-0 mt-0.5" />
            <p className="flex-1 whitespace-pre-line break-words">{mensaje}</p>
            <button
              onClick={() => cerrar(id)}
              className="shrink-0 opacity-80 hover:opacity-100"
              aria-label="Cerrar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
