// src/generators/springGenerator.js
// Genera los archivos de un proyecto Spring Boot (Maven) a partir del modelo.

const ejs = require('ejs');
const fs = require('fs-extra');
const path = require('path');

const TEMPLATES = path.join(__dirname, '..', 'templates');

const render = (archivo, datos) => ejs.renderFile(path.join(TEMPLATES, archivo), datos);

const escribir = async (destino, contenido) => {
    await fs.ensureDir(path.dirname(destino));
    await fs.writeFile(destino, contenido, 'utf8');
};

// Nombre de paquete Java válido: solo minúsculas, números y guion bajo.
const nombreProyecto = (texto) => {
    let s = String(texto || 'proyecto')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '');
    if (!s) s = 'proyecto';
    if (/^[0-9]/.test(s)) s = `p${s}`;
    return s;
};

const generarReadme = (projectName, modelo) => {
    const filas = modelo.entidades
        .filter((e) => e.estereotipo !== 'abstract')
        .map((e) => `| ${e.javaName} | /api/${e.path}s |`)
        .join('\n');
    const avisos = modelo.advertencias.length
        ? `\n## Avisos de la generación\n\n${modelo.advertencias.map((a) => `- ${a}`).join('\n')}\n`
        : '';
    return `# ${projectName}

Backend Spring Boot generado automáticamente desde el diagrama UML.

## Cómo ejecutarlo

1. Crea la base de datos en PostgreSQL (por defecto \`db_pruebass\`, usuario \`postgres\`, contraseña \`password\`).
   Puedes cambiarlo en \`src/main/resources/application.properties\` o con las variables de entorno
   \`DB_URL\`, \`DB_USER\` y \`DB_PASSWORD\`.
2. Ejecuta \`mvn spring-boot:run\` (Java 17 o superior).
3. La API queda en \`http://localhost:8081\` y la documentación Swagger en \`http://localhost:8081/swagger-ui.html\`.

## Usuarios (para la app móvil)

- \`POST /api/auth/registro\` con \`{ "nombre": "...", "email": "...", "password": "..." }\`
- \`POST /api/auth/login\` con \`{ "email": "...", "password": "..." }\` → devuelve \`token\`
- El resto de rutas \`/api/**\` piden el header \`Authorization: Bearer <token>\`.
  Para probar sin token pon \`app.auth.enabled=false\` en \`application.properties\`.
- El token vence a las 24 horas (\`app.auth.token-horas\`); después hay que iniciar sesión otra vez.

## Endpoints CRUD

Cada entidad tiene GET (lista), GET /{id}, POST, PUT /{id} y DELETE /{id}.
Para enviar una relación se manda el id del registro relacionado, por ejemplo \`"cliente": { "id": 1 }\`.

| Entidad | Ruta |
|---|---|
${filas}
${avisos}`;
};

// Genera el proyecto completo dentro de "raiz".
const generarSpring = async (modelo, projectNameCrudo, raiz) => {
    const projectName = nombreProyecto(projectNameCrudo);
    const base = path.join(raiz, 'src', 'main', 'java', 'com', 'example', projectName);
    const recursos = path.join(raiz, 'src', 'main', 'resources');
    const datosBase = { projectName };

    const javaDe = (id) => modelo.porId[id].javaName;

    await escribir(path.join(raiz, 'pom.xml'), await render('pom.xml.ejs', datosBase));
    await escribir(path.join(base, 'DemoApplication.java'), await render('DemoApplication.java.ejs', datosBase));
    await escribir(path.join(recursos, 'application.properties'), await render('application.properties.ejs', datosBase));
    await escribir(path.join(raiz, 'README.md'), generarReadme(projectName, modelo));

    // Usuarios, seguridad y manejo de errores
    const fijos = [
        ['AppUser.java.ejs', path.join(base, 'domain', 'AppUser.java')],
        ['AppUserRepository.java.ejs', path.join(base, 'repository', 'AppUserRepository.java')],
        ['AuthController.java.ejs', path.join(base, 'controller', 'AuthController.java')],
        ['AuthUtils.java.ejs', path.join(base, 'config', 'AuthUtils.java')],
        ['AuthInterceptor.java.ejs', path.join(base, 'config', 'AuthInterceptor.java')],
        ['WebConfig.java.ejs', path.join(base, 'config', 'WebConfig.java')],
        ['GlobalExceptionHandler.java.ejs', path.join(base, 'config', 'GlobalExceptionHandler.java')]
    ];
    for (const [tpl, destino] of fijos) {
        await escribir(destino, await render(path.join('spring', tpl), datosBase));
    }

    // Enumeraciones
    for (const en of modelo.enums) {
        await escribir(path.join(base, 'domain', `${en.javaName}.java`), await render('enum.ejs', { projectName, clase: en }));
    }

    // Entidades
    for (const clase of modelo.entidades) {
        const EntityName = clase.javaName;
        const esAbstracta = clase.estereotipo === 'abstract';
        const datos = {
            projectName,
            clase,
            EntityName,
            entityPath: clase.path,
            padre: clase.padreId ? javaDe(clase.padreId) : null,
            tieneHijos: clase.hijos.length > 0,
            esAbstracta,
            relaciones: clase.relaciones.map((r) => ({ ...r, destinoJava: javaDe(r.destinoId) })),
            inversas: clase.inversas.map((i) => ({ ...i, destinoJava: javaDe(i.destinoId) })),
            // Lados inversos propios y heredados: el PUT debe conservarlos
            colecciones: (() => {
                const lista = [];
                let c = clase;
                while (c) {
                    c.inversas.forEach((i) => lista.push(i.campo));
                    c = c.padreId ? modelo.porId[c.padreId] : null;
                }
                return lista;
            })()
        };

        await escribir(path.join(base, 'domain', `${EntityName}.java`), await render('entity.ejs', datos));
        await escribir(path.join(base, 'repository', `${EntityName}Repository.java`), await render('repository.ejs', datos));

        // Una clase abstracta no se puede instanciar: no lleva servicio ni controlador
        if (!esAbstracta) {
            await escribir(path.join(base, 'service', `${EntityName}Service.java`), await render('service.ejs', datos));
            await escribir(path.join(base, 'controller', `${EntityName}Controller.java`), await render('controller.ejs', datos));
        }
    }

    return { projectName };
};

module.exports = { generarSpring, nombreProyecto };
