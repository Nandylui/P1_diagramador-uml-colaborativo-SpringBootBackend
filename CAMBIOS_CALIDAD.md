# Mejoras de calidad (7 factores)

Cambios hechos el 19-dic-2026 después de la revisión de calidad. El estado anterior quedó guardado en el commit
"Correcciones del primer parcial..." por si hace falta volver atrás.

## 1. Correcto
- Ctrl+S (guardar) y Ctrl+Shift+S (guardar como) ahora funcionan, como anuncia el menú Archivo.
- La app Flutter muestra el nombre del registro en las listas (antes usaba el primer texto, como la descripción).

## 2. Fiable
- 9 pruebas automáticas en `Backend/test` (`npm test`).
- El servidor revisa la forma de los cambios que llegan por el socket antes de guardarlos.
- Un error de la base de datos ya no apaga todo el servidor; los errores no previstos responden JSON.
- Si la sesión vence, la página vuelve al inicio de sesión con un aviso (antes fallaba sin explicar).

## 3. Eficiente
- El límite de peticiones a la IA (30 por minuto) evita gastar la cuota por clics repetidos.
- Las subidas tienen tamaño máximo, así un archivo enorme no llena la memoria.

## 4. Fácil de usar
- Deshacer / rehacer con Ctrl+Z / Ctrl+Y o con los botones de la barra (se comparte con los colaboradores).
- Los mensajes salen como avisos dentro de la página, no con alert().
- Tocar un elemento de la paleta lo agrega al lienzo (sirve en el celular, donde no se puede arrastrar).
- Mensajes claros cuando no hay conexión con el servidor.

## 5. Fácil de mantener
- La URL del backend está en un solo lugar: `Frontend/src/config.js` (antes en 15 lugares).
- `Pizarra.jsx` bajó de 2.714 a ~2.330 líneas: la clase UML y las relaciones están en
  `components/diagrama/ElementosUML.jsx`; deshacer, avisos y sesión en `utils/`.
- Se quitaron archivos sin uso (OpenRouter, plantillas dto/vista/index.html).
- `.env.example` en Backend y Frontend, y `README.md` con los pasos.
- ESLint sin errores.

## 6. Seguro
- Registro validado en el servidor (correo válido, contraseña de 6 a 72 caracteres, nombre de 3 a 50).
- El login responde "Correo o contraseña incorrectos" en ambos casos (no revela qué correos existen).
- Límite de 10 intentos de login cada 15 minutos por IP (y 20 registros por hora).
- Token inválido o vencido responde 401 (antes 400). Los errores ya no muestran detalles internos de la BD.
- CORS configurable con `CORS_ORIGIN`; cabeceras de seguridad básicas.
- XMI: solo .xmi/.xml de hasta 5 MB. Imágenes: JPG/PNG/WEBP de hasta 8 MB.
- Código de invitación generado con azar criptográfico.
- Spring Boot generado: el token vence a las 24 h (`app.auth.token-horas`).

## 7. Portable
- La herramienta se adapta al celular: paneles plegables que no tapan el lienzo, barra que se acomoda,
  arrastrar mueve el lienzo en pantallas táctiles.
- Se puede abrir desde el celular en la misma red (`http://IP-del-PC:5173`).
- Lista para la nube: `DATABASE_URL`, `PORT`, `CORS_ORIGIN` y `VITE_API_URL` (por ejemplo, Railway).

## Cómo se verificó
- `npm test` en Backend: 9 de 9 pruebas correctas.
- ESLint y `vite build` del Frontend sin errores.
- Prueba completa con PostgreSQL: registro, login, salas, dos usuarios en la misma pizarra, deshacer compartido,
  límites de subida, límite de login y sesión vencida.
- Spring Boot generado compilado con Maven y probado contra PostgreSQL (token vencido, CRUD, logout).
- Vista de celular (390 px) y de escritorio revisadas en el navegador.
