# Cambios para el primer parcial

Resumen de las correcciones hechas al proyecto y cómo probarlas.
La versión anterior de los archivos quedó copiada en `_respaldo_antes_correcciones/`.

## 1. Generador Spring Boot ("Exportar S_B")

Archivos: `Backend/src/generators/modelo.js`, `Backend/src/generators/springGenerator.js`,
`Backend/src/templates/*.ejs`, `Backend/src/templates/spring/*.ejs`, `Backend/src/controllers/exportController.js`.

- Registro e inicio de sesión de usuarios: `POST /api/auth/registro`, `POST /api/auth/login`
  (devuelve un token), `GET /api/auth/perfil`, `POST /api/auth/logout`. Contraseñas con BCrypt.
- Las rutas `/api/**` piden `Authorization: Bearer <token>`. Para probar sin token:
  `app.auth.enabled=false` en `application.properties`.
- Relaciones según la multiplicidad: 1→* (`@ManyToOne` + lista `@OneToMany`), *→1, 1→1 (`@OneToOne` única).
- Herencia (Generalización): `extends` con `@Inheritance(JOINED)`. Clases abstractas sin controlador.
- Composición: al borrar el todo se borran sus partes (cascada).
- N:M: la clase intermedia genera una entidad con las dos llaves foráneas. Si no hay clase
  intermedia, se crea una automáticamente (por ejemplo `AlumnoMateria`).
- Tipos reales: `int`, `long`, `double`, `float`, `decimal`, `boolean`, `Date`, `DateTime`, `time`
  y enumeraciones (`@Enumerated`).
- Nombres repetidos, con acentos, palabras reservadas (`class`, `Order`, `User`) ya no rompen la compilación.
- El PUT ya no borra los registros relacionados; los errores de BD devuelven JSON claro (409/400).
- BD configurable con variables de entorno `DB_URL`, `DB_USER`, `DB_PASSWORD` (por defecto `db_pruebass`).
- El zip incluye un `README.md` con los pasos y la lista de endpoints.

Probado: compila con Maven y corre contra PostgreSQL (registro, login, CRUD, herencia,
1:1, 1:N, N:M y borrado en cascada).

## 2. App móvil Flutter ("Exportar Flutter")

Archivos: `Backend/src/generators/flutterGenerator.js`, `Backend/src/templates/flutter/`.

- Botón nuevo "Exportar Flutter" en la pizarra y en la lista de salas.
- Pantallas: inicio de sesión, registro, menú con una opción por clase, lista y formulario
  para crear, editar y borrar. Las relaciones se eligen con una lista desplegable.
- Pasos: descomprimir, `flutter create --platforms=android,ios,web .`, `flutter pub get`,
  `flutter run`. La URL del backend se cambia en `lib/config.dart` (emulador: `http://10.0.2.2:8081`).

Probado: `flutter analyze` sin errores, pruebas de widgets correctas y flujo completo
(registro, login, crear, editar, borrar) contra el backend Spring generado.

## 3. Clase intermedia (N:M) en la pizarra

Archivo: `Frontend/src/utils/intermedias.js`.

- Las PK salen con el nombre real de cada clase; si las dos clases se llaman igual quedan
  `id_x_origen` e `id_x_destino`.
- Al renombrar una clase se actualizan el nombre y las PK de su clase intermedia.
- Al borrar la asociación o una de las clases se borra también la clase intermedia.
- Ya no se duplica al importar un XMI ni al volver a escribir la multiplicidad.
- Si la IA crea una relación N:M también se crea su clase intermedia.

## 4. Exportar / importar XMI (Enterprise Architect)

Archivo: `Backend/src/controllers/xmiController.js`.

- Atributos con su tipo y visibilidad; métodos con parámetros y tipo de retorno.
- Interfaces (`uml:Interface`), clases abstractas (`isAbstract`), enumeraciones (`uml:Enumeration`).
- Clase intermedia como `uml:AssociationClass`; roles y multiplicidades en cada extremo.
- Los nombres con `&`, `<` o comillas ya no rompen el XML.
- Exportar y volver a importar devuelve el mismo diagrama (probado).
- **Pendiente de probar en Enterprise Architect**: no tengo EA para verificarlo, sobre todo la clase asociativa.

## 5. Foto → diagrama

Archivos: `Backend/src/controllers/aiController.js`, `Frontend/src/utils/imagen.js`.

- La IA devuelve la posición de cada clase en la foto y se respeta la distribución.
- Reconoce interfaces, clases abstractas, enumeraciones, roles y clases asociativas.
- Si ya hay un diagrama pregunta si reemplazarlo o agregar el de la foto al lado.

## 6. Colaboración en tiempo real

Archivos: `Backend/src/realtime/colaboracion.js`, `Backend/src/server.js`, `Frontend/src/utils/colaboracion.js`.

- Se envían solo los nodos y relaciones que cambiaron: dos personas pueden editar clases
  distintas a la vez sin pisarse.
- El servidor guarda el diagrama en la BD agrupando los cambios (cada 1,5 s), ya no en cada movimiento.
- El socket exige el token y que el usuario pertenezca a la sala.
- En la cabecera de la sala se ve quién está conectado (iniciales) y un punto verde/rojo de conexión.

Probado con dos navegadores a la vez.

## 7. UML 2.5

- Paleta con Clase abstracta y Enumeración (además de Clase e Interface).
- En Propiedades: campo "Tipo" para cambiar entre clase, abstracta, interfaz y enumeración.
- En una relación: cambiar el tipo y escribir los roles de cada extremo (se ven sobre la línea).
- La IA por texto/voz también puede crear clases abstractas, interfaces y enumeraciones, y relaciones con roles.
