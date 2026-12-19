// src/utils/sesion.js
// Si el backend responde 401 (sesión vencida o token inválido) en cualquier pantalla,
// se borra el token y se vuelve al inicio de sesión con un aviso, en vez de fallar en silencio.
import { API_URL } from "../config";
import { avisar } from "./avisos";

const RUTAS_PUBLICAS = ["/api/auth/login", "/api/auth/registro"];

export const vigilarSesion = () => {
  const fetchOriginal = window.fetch.bind(window);
  let redirigiendo = false;

  window.fetch = async (recurso, opciones) => {
    const respuesta = await fetchOriginal(recurso, opciones);
    const url = typeof recurso === "string" ? recurso : recurso?.url || "";
    const esApi = url.startsWith(API_URL);
    const esPublica = RUTAS_PUBLICAS.some((r) => url.includes(r));
    if (respuesta.status === 401 && esApi && !esPublica && !redirigiendo) {
      redirigiendo = true;
      sessionStorage.removeItem("token");
      avisar("Tu sesión expiró. Vuelve a iniciar sesión.", "error");
      setTimeout(() => window.location.assign("/login"), 1500);
    }
    return respuesta;
  };
};
