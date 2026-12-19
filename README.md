# Diagramador UML colaborativo con IA

Herramienta web para diseñar diagramas de clases UML 2.5 en equipo y en tiempo real, con asistente de IA
(texto, voz y foto), importación/exportación XMI para Enterprise Architect y generación de un backend
Spring Boot y una app móvil Flutter.

- `Backend/`: Node.js + Express + Socket.IO + PostgreSQL. IA con Google Gemini.
- `Frontend/`: React + Vite + React Flow + Tailwind.
- Detalle de los cambios: `CAMBIOS_PRIMER_PARCIAL.md` y `CAMBIOS_CALIDAD.md`.

## Cómo ejecutarlo en tu PC

1. **Backend**
   ```bash
   cd Backend
   npm install
   copy .env.example .env      # en Linux/Mac: cp .env.example .env  (y completa los valores)
   npm run dev
   ```
2. **Frontend**
   ```bash
   cd Frontend
   npm install
   npm run dev
   ```
   Abre http://localhost:5173. Desde el celular, en la misma red Wi-Fi: `http://IP-de-tu-PC:5173`
   (el frontend busca el backend en la misma IP, puerto 3000; si Windows pregunta, permite Node.js en el firewall).

## Pruebas automáticas

```bash
cd Backend
npm test
```
Prueban la colaboración en tiempo real, la validación del registro, el límite de intentos de login,
el modelo UML, la generación del proyecto Spring Boot y el XMI de ida y vuelta. No necesitan base de datos.

## Variables de entorno

| Dónde | Variable | Para qué |
|---|---|---|
| Backend | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL local |
| Backend | `DATABASE_URL`, `DB_SSL` | PostgreSQL en la nube (Railway la crea sola) |
| Backend | `JWT_SECRET` (obligatoria), `JWT_EXPIRES_IN` | Firma y duración de las sesiones |
| Backend | `CORS_ORIGIN` | URL(s) del frontend permitidas, separadas por coma |
| Backend | `GEMINI_API_KEY`, `GEMINI_MODELS` | Asistente de IA |
| Frontend | `VITE_API_URL` | URL del backend cuando no está en el mismo equipo (producción) |

## Publicar en Railway (resumen)

1. Servicio **Backend** (carpeta `Backend`, inicio `npm start`) + base **PostgreSQL** de Railway.
   Variables: `DATABASE_URL` (referencia a la BD), `JWT_SECRET`, `GEMINI_API_KEY` y `CORS_ORIGIN` con la URL del frontend.
   Crea las tablas (`usuarios`, `rooms`, `user_room`, `ai_messages`) igual que en tu BD local.
2. Servicio **Frontend** (carpeta `Frontend`): variable `VITE_API_URL` con la URL del backend,
   compilación `npm run build` y publicar la carpeta `dist`.
