// src/config.js
// Dirección del backend en un solo lugar.
//  - En desarrollo se usa el mismo equipo que sirve la página, puerto 3000.
//    Así funciona tanto en http://localhost:5173 como desde el celular
//    en la misma red (http://192.168.x.x:5173).
//  - En producción (Railway, etc.) se define VITE_API_URL al compilar,
//    por ejemplo VITE_API_URL=https://mi-backend.up.railway.app
const urlPorDefecto = `${window.location.protocol}//${window.location.hostname}:3000`;

export const API_URL = (import.meta.env.VITE_API_URL || urlPorDefecto).replace(/\/+$/, "");
