// src/generators/modelo.js
// Convierte el diagrama de la pizarra (nodes/edges de React Flow) en un modelo
// normalizado que usan los generadores de Spring Boot y de Flutter.
//
// Reglas principales:
//  - Clases: "umlClass". El estereotipo va en la primera línea de la etiqueta:
//      "<<interface>>\nNombre", "<<abstract>>\nNombre", "<<enumeration>>\nNombre".
//  - Generalización: el ORIGEN hereda del DESTINO (la flecha apunta al padre).
//  - Asociación / Agregación / Composición: el rombo está en el ORIGEN (todo),
//    fromMultiplicity va junto al origen y toMultiplicity junto al destino.
//      1 -> *  : el destino recibe la llave foránea hacia el origen.
//      * -> 1  : el origen recibe la llave foránea hacia el destino.
//      1 -> 1  : el destino recibe la llave foránea (única) hacia el origen.
//      * -> *  : se usa la clase intermedia (enlace "associativeLink") o, si no
//                existe, se crea una entidad intermedia automáticamente.
//  - Composición 1 -> *: el todo borra en cascada a sus partes.
//  - Realización y Dependencia no generan columnas.

const JAVA_RESERVADAS = new Set([
    'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const',
    'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final', 'finally', 'float',
    'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native',
    'new', 'package', 'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp',
    'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient', 'try', 'void',
    'volatile', 'while', 'true', 'false', 'null', 'var', 'record', 'yield', 'sealed', 'permits'
]);

// Palabras reservadas de Dart que no pueden ser nombres de campo en el modelo Flutter.
const DART_RESERVADAS = new Set([
    'assert', 'break', 'case', 'catch', 'class', 'const', 'continue', 'default', 'do', 'else',
    'enum', 'extends', 'false', 'final', 'finally', 'for', 'if', 'in', 'is', 'new', 'null',
    'rethrow', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'var', 'void',
    'while', 'with'
]);

// Nombres de clases que el generador ya usa: una clase del diagrama no puede llamarse igual.
const NOMBRES_GENERADOS = new Set([
    'AppUser', 'AppUserRepository', 'AuthController', 'AuthInterceptor', 'AuthUtils', 'WebConfig', 'GlobalExceptionHandler',
    'DemoApplication', 'Object', 'String', 'Integer', 'Long', 'Double', 'Float', 'Boolean',
    'List', 'Set', 'Map', 'Optional', 'Entity', 'Table', 'Id', 'Column', 'BigDecimal',
    'LocalDate', 'LocalDateTime', 'LocalTime', 'Override', 'Service', 'Repository'
]);

const quitarAcentos = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Separa el estereotipo de la etiqueta: "<<interface>>\nPersona" -> { estereotipo, nombre }
const parsearEtiqueta = (label) => {
    const texto = String(label || '').trim();
    const m = texto.match(/^<<\s*([^>]+?)\s*>>\s*\n?\s*([\s\S]*)$/);
    if (m) {
        const est = m[1].toLowerCase();
        let estereotipo = 'class';
        if (est.startsWith('interface')) estereotipo = 'interface';
        else if (est.startsWith('abstract')) estereotipo = 'abstract';
        else if (est.startsWith('enum')) estereotipo = 'enum';
        return { estereotipo, nombre: m[2].trim() || 'Clase' };
    }
    return { estereotipo: 'class', nombre: texto || 'Clase' };
};

// Identificador Java/Dart válido a partir de un texto libre (sin acentos ni espacios).
const identificador = (texto, respaldo = 'campo') => {
    let s = quitarAcentos(texto).replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    if (!s) s = respaldo;
    if (/^[0-9]/.test(s)) s = `_${s}`;
    return s;
};

const capitalizar = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const minusculaInicial = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

// "fecha_nacimiento" -> "fechaNacimiento"; "Nombre Completo" -> "nombreCompleto"
const aCamel = (texto, respaldo) => {
    const base = identificador(texto, respaldo);
    const partes = base.split('_').filter(Boolean);
    if (partes.length === 0) return respaldo;
    const camel = partes
        .map((p, i) => (i === 0 ? p : capitalizar(p)))
        .join('');
    return minusculaInicial(camel);
};

// Nombre de clase Java: conserva el estilo del diagrama (Detalle_Venta, DetalleVenta...).
const nombreClaseJava = (nombre) => capitalizar(identificador(nombre, 'Clase'));

// Nombre de tabla / columna en minúsculas y con guiones bajos.
const aSnake = (texto) =>
    identificador(texto, 'tabla')
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/_+/g, '_')
        .toLowerCase();

const campoSeguro = (nombre) => {
    let n = nombre;
    if (JAVA_RESERVADAS.has(n) || DART_RESERVADAS.has(n)) n = `${n}Valor`;
    return n;
};

const esMuchos = (mult) => {
    const v = String(mult || '').trim().toLowerCase();
    if (!v) return false;
    if (v.includes('*') || v.includes('n') || v.includes('m')) return true;
    const numeros = v.match(/\d+/g);
    if (numeros) return numeros.some((x) => parseInt(x, 10) > 1);
    return false;
};

// Tipos UML / SQL / Java -> tipo Java
const tipoJava = (tipo, enumsPorNombre) => {
    const original = String(tipo || '').trim();
    const t = original.toLowerCase().replace(/\[.*\]$/, '').replace(/\(.*\)$/, '').trim();
    if (enumsPorNombre && enumsPorNombre[t]) return { java: enumsPorNombre[t], esEnum: true };
    if (!t) return { java: 'String' };
    if (['string', 'text', 'texto', 'char', 'character', 'varchar', 'cadena', 'str'].includes(t) || t.startsWith('varchar') || t.startsWith('char')) return { java: 'String' };
    if (['int', 'integer', 'entero', 'smallint', 'short', 'tinyint', 'int4', 'serial'].includes(t)) return { java: 'Integer' };
    if (['long', 'bigint', 'int8', 'bigserial'].includes(t)) return { java: 'Long' };
    if (['double', 'real', 'float8', 'double precision'].includes(t)) return { java: 'Double' };
    if (['float', 'float4'].includes(t)) return { java: 'Float' };
    if (['decimal', 'numeric', 'bigdecimal', 'money', 'number'].includes(t) || t.startsWith('numeric') || t.startsWith('decimal')) return { java: 'BigDecimal' };
    if (['boolean', 'bool', 'bit', 'booleano'].includes(t)) return { java: 'Boolean' };
    if (['date', 'localdate', 'fecha'].includes(t)) return { java: 'LocalDate' };
    if (['datetime', 'timestamp', 'localdatetime', 'fechahora'].includes(t)) return { java: 'LocalDateTime' };
    if (['time', 'localtime', 'hora'].includes(t)) return { java: 'LocalTime' };
    return { java: 'String' };
};

// "+ nombre: String = 'x'" -> { nombre: 'nombre', tipo: 'String' }
const parsearAtributo = (texto) => {
    let limpio = String(texto || '').trim();
    limpio = limpio.replace(/^[+\-#~]\s*/, '');
    limpio = limpio.replace(/=.*$/, '').replace(/\{.*\}$/, '').trim();
    const idx = limpio.indexOf(':');
    const nombre = (idx >= 0 ? limpio.slice(0, idx) : limpio).trim();
    const tipo = (idx >= 0 ? limpio.slice(idx + 1) : '').trim();
    return { nombre, tipo };
};

// Comparación tolerante de nombres de clase ("detalle_venta" == "DetalleVenta")
const claveNombre = (s) => quitarAcentos(s).toLowerCase().replace(/[^a-z0-9]/g, '');

const construirModelo = (nodes = [], edges = []) => {
    const advertencias = [];
    const nodosClase = (nodes || []).filter((n) => n && n.type === 'umlClass' && n.data);

    // ---------- 1. Clases ----------
    const clases = [];
    const porId = {};
    const nombresUsados = new Set();

    nodosClase.forEach((nodo) => {
        const { estereotipo, nombre } = parsearEtiqueta(nodo.data.label);
        let javaName = nombreClaseJava(nombre);
        if (NOMBRES_GENERADOS.has(javaName)) javaName = `${javaName}Entidad`;
        let candidato = javaName;
        let i = 2;
        while (nombresUsados.has(candidato.toLowerCase())) candidato = `${javaName}${i++}`;
        if (candidato !== javaName) {
            advertencias.push(`La clase "${nombre}" está repetida; se generó como ${candidato}.`);
        }
        javaName = candidato;
        nombresUsados.add(javaName.toLowerCase());

        const clase = {
            id: nodo.id,
            nombre,
            estereotipo,
            javaName,
            tableName: aSnake(javaName),
            path: javaName.toLowerCase(),
            atributosCrudos: Array.isArray(nodo.data.atributos) ? nodo.data.atributos : [],
            campos: [],
            relaciones: [], // ManyToOne / OneToOne (dueñas de la FK)
            inversas: [], // OneToMany (lado "uno")
            padreId: null,
            hijos: [],
            literales: [],
            esIntermedia: false,
            vinculos: null, // para clases intermedias: [idOrigen, idDestino]
            camposUsados: new Set(['id']),
            columnasUsadas: new Set(['id'])
        };
        porId[nodo.id] = clase;
        clases.push(clase);
    });

    const enumsPorNombre = {};
    clases
        .filter((c) => c.estereotipo === 'enum')
        .forEach((c) => {
            enumsPorNombre[c.nombre.toLowerCase()] = c.javaName;
            enumsPorNombre[c.javaName.toLowerCase()] = c.javaName;
            const usados = new Set();
            c.literales = c.atributosCrudos
                .map((a) => parsearAtributo(a).nombre)
                .map((n) => identificador(n, 'VALOR').toUpperCase())
                .filter((n) => n && !usados.has(n) && usados.add(n));
            if (c.literales.length === 0) c.literales = ['VALOR'];
        });

    const esPersistible = (c) => c && (c.estereotipo === 'class' || c.estereotipo === 'abstract');

    // Toda la jerarquía de herencia comparte los nombres de campo (un hijo no
    // puede repetir un campo del padre y viceversa).
    const raiz = (c) => {
        let r = c;
        while (r.padreId && porId[r.padreId]) r = porId[r.padreId];
        return r;
    };
    const familia = (c) => {
        const lista = [];
        const visitar = (x) => {
            lista.push(x);
            x.hijos.forEach((h) => porId[h] && visitar(porId[h]));
        };
        visitar(raiz(c));
        return lista;
    };
    const reservarCampo = (clase, base) => {
        const nombre = campoSeguro(base);
        const usados = new Set();
        familia(clase).forEach((x) => x.camposUsados.forEach((n) => usados.add(n)));
        let candidato = nombre;
        let i = 2;
        while (usados.has(candidato)) candidato = `${nombre}${i++}`;
        clase.camposUsados.add(candidato);
        return candidato;
    };
    const reservarColumna = (clase, base) => {
        let candidato = base;
        let i = 2;
        while (clase.columnasUsadas.has(candidato)) candidato = `${base}_${i++}`;
        clase.columnasUsadas.add(candidato);
        return candidato;
    };

    // ---------- 2. Clases intermedias (enlace punteado) ----------
    const aristasConIntermedia = new Set();
    (edges || [])
        .filter((e) => e && e.type === 'associativeLink')
        .forEach((e) => {
            const intermedia = porId[e.source];
            const a = porId[e.data?.originalSource];
            const b = porId[e.data?.originalTarget];
            if (!intermedia || !a || !b || !esPersistible(intermedia)) return;
            intermedia.esIntermedia = true;
            intermedia.vinculos = [a.id, b.id];
            // Marcamos la asociación N:M original para no duplicarla
            (edges || []).forEach((x) => {
                if (x.type !== 'associativeLink' && x.source === a.id && x.target === b.id) aristasConIntermedia.add(x.id);
                if (x.type !== 'associativeLink' && x.source === b.id && x.target === a.id) aristasConIntermedia.add(x.id);
            });
        });

    // ---------- 3. Herencia ----------
    (edges || []).forEach((e) => {
        if (!e || e.type === 'associativeLink' || e.data?.label !== 'Generalización') return;
        const hijo = porId[e.source];
        const padre = porId[e.target];
        if (!esPersistible(hijo) || !esPersistible(padre) || hijo === padre) return;
        if (hijo.padreId) {
            advertencias.push(`${hijo.javaName} ya hereda de otra clase; Java solo permite una superclase.`);
            return;
        }
        // Evitar ciclos A -> B -> A
        let p = padre;
        while (p) {
            if (p === hijo) {
                advertencias.push(`Herencia circular entre ${hijo.javaName} y ${padre.javaName}; se ignoró.`);
                return;
            }
            p = p.padreId ? porId[p.padreId] : null;
        }
        hijo.padreId = padre.id;
        padre.hijos.push(hijo.id);
    });

    // ---------- 4. Relaciones a partir de las líneas ----------
    const agregarFK = (duena, destino, opciones) => {
        const base = opciones.rol ? aCamel(opciones.rol, 'ref') : minusculaInicial(destino.javaName);
        const campo = reservarCampo(duena, base);
        const columna = reservarColumna(duena, `id_${aSnake(opciones.rol ? aCamel(opciones.rol, 'ref') : destino.javaName)}`);
        const rel = {
            tipo: opciones.unoAUno ? 'OneToOne' : 'ManyToOne',
            destinoId: destino.id,
            campo,
            columna,
            obligatoria: !!opciones.obligatoria
        };
        duena.relaciones.push(rel);
        return rel;
    };

    const agregarInversa = (uno, muchos, relFK, opciones) => {
        const unoAUno = !!opciones.unoAUno;
        const base = opciones.rol
            ? aCamel(opciones.rol, 'lista')
            : `${minusculaInicial(muchos.javaName)}${unoAUno ? '' : 's'}`;
        const campo = reservarCampo(uno, base);
        uno.inversas.push({
            tipo: unoAUno ? 'OneToOne' : 'OneToMany',
            destinoId: muchos.id,
            campo,
            mappedBy: relFK.campo,
            cascada: !!opciones.cascada
        });
    };

    const intermediasSinteticas = [];

    (edges || []).forEach((e) => {
        if (!e || e.type === 'associativeLink') return;
        const etiqueta = e.data?.label || 'Asociación';
        if (!['Asociación', 'Agregación', 'Composición'].includes(etiqueta)) return;
        if (aristasConIntermedia.has(e.id)) return;

        const origen = porId[e.source];
        const destino = porId[e.target];
        if (!esPersistible(origen) || !esPersistible(destino)) return;
        if (origen.esIntermedia || destino.esIntermedia) {
            // La clase intermedia ya recibe sus FKs por el enlace punteado; si el
            // usuario además la conectó a mano, tratamos la línea como relación normal.
        }

        const multOrigen = e.data?.fromMultiplicity || '1';
        const multDestino = e.data?.toMultiplicity || '1';
        const rolOrigen = e.data?.fromRole || '';
        const rolDestino = e.data?.toRole || '';
        const muchosOrigen = esMuchos(multOrigen);
        const muchosDestino = esMuchos(multDestino);
        const composicion = etiqueta === 'Composición';

        if (muchosOrigen && muchosDestino) {
            // N:M sin clase intermedia en el diagrama: creamos una entidad intermedia.
            let javaName = `${origen.javaName}${destino.javaName}`;
            let candidato = javaName;
            let i = 2;
            while (nombresUsados.has(candidato.toLowerCase())) candidato = `${javaName}${i++}`;
            nombresUsados.add(candidato.toLowerCase());
            const sintetica = {
                id: `__intermedia_${e.id}`,
                nombre: candidato,
                estereotipo: 'class',
                javaName: candidato,
                tableName: aSnake(candidato),
                path: candidato.toLowerCase(),
                atributosCrudos: [],
                campos: [],
                relaciones: [],
                inversas: [],
                padreId: null,
                hijos: [],
                literales: [],
                esIntermedia: true,
                vinculos: [origen.id, destino.id],
                camposUsados: new Set(['id']),
                columnasUsadas: new Set(['id']),
                sintetica: true
            };
            porId[sintetica.id] = sintetica;
            intermediasSinteticas.push(sintetica);
            advertencias.push(`Relación muchos a muchos entre ${origen.javaName} y ${destino.javaName}: se generó la entidad intermedia ${candidato}.`);
            return;
        }

        if (!muchosOrigen && muchosDestino) {
            // 1 -> *: el destino guarda la FK hacia el origen
            const fk = agregarFK(destino, origen, { rol: rolOrigen });
            agregarInversa(origen, destino, fk, { rol: rolDestino, cascada: composicion });
        } else if (muchosOrigen && !muchosDestino) {
            // * -> 1: el origen guarda la FK hacia el destino
            const fk = agregarFK(origen, destino, { rol: rolDestino });
            agregarInversa(destino, origen, fk, { rol: rolOrigen, cascada: false });
        } else {
            // 1 -> 1: el destino (la parte) guarda la FK única hacia el origen.
            // En una composición el todo además borra su parte en cascada.
            const fk = agregarFK(destino, origen, { rol: rolOrigen, unoAUno: true });
            if (composicion) agregarInversa(origen, destino, fk, { rol: rolDestino, cascada: true, unoAUno: true });
        }
    });

    clases.push(...intermediasSinteticas);

    // ---------- 5. FKs de las clases intermedias ----------
    clases
        .filter((c) => c.esIntermedia && c.vinculos)
        .forEach((c) => {
            const [idA, idB] = c.vinculos;
            const a = porId[idA];
            const b = porId[idB];
            [a, b].forEach((destino, idx) => {
                // Si el usuario ya unió la clase intermedia con esa clase a mano, no se duplica la FK
                if (a !== b && c.relaciones.some((r) => r.destinoId === destino.id)) return;
                let rol = '';
                if (a === b) rol = `${minusculaInicial(destino.javaName)}${idx === 0 ? 'Origen' : 'Destino'}`;
                const fk = agregarFK(c, destino, { rol, obligatoria: true });
                agregarInversa(destino, c, fk, { cascada: true });
            });
        });

    // ---------- 6. Atributos ----------
    const clavesClase = {};
    clases.forEach((c) => {
        if (esPersistible(c)) clavesClase[claveNombre(c.nombre)] = c;
        if (esPersistible(c)) clavesClase[claveNombre(c.javaName)] = c;
    });

    // Padres antes que hijos, para saber qué atributos ya se heredan
    const profundidad = (c) => {
        let d = 0;
        let p = c.padreId ? porId[c.padreId] : null;
        while (p) {
            d++;
            p = p.padreId ? porId[p.padreId] : null;
        }
        return d;
    };
    const camposHeredados = (c) => {
        const lista = new Set();
        let p = c.padreId ? porId[c.padreId] : null;
        while (p) {
            p.campos.forEach((x) => lista.add(x.campo));
            p = p.padreId ? porId[p.padreId] : null;
        }
        return lista;
    };

    clases
        .filter((c) => esPersistible(c) && !c.sintetica)
        .sort((x, y) => profundidad(x) - profundidad(y))
        .forEach((c) => {
            const heredados = camposHeredados(c);
            c.atributosCrudos.forEach((crudo) => {
                const { nombre, tipo } = parsearAtributo(crudo);
                if (!nombre) return;
                const clave = nombre.toLowerCase();
                if (clave === 'id') return; // la PK se genera siempre

                // Atributos tipo "id_cliente": en una clase intermedia son las PK de las
                // clases relacionadas (ya cubiertas por sus FKs). En una clase normal, si
                // apuntan a una clase del diagrama, se convierten en llave foránea.
                if (clave.startsWith('id_')) {
                    if (c.esIntermedia) return;
                    const ref = clavesClase[claveNombre(nombre.slice(3))];
                    if (ref) {
                        const yaExiste = c.relaciones.some((r) => r.destinoId === ref.id);
                        if (!yaExiste) agregarFK(c, ref, {});
                        return;
                    }
                }

                const { java, esEnum } = tipoJava(tipo, enumsPorNombre);
                // Un atributo que ya está en la superclase se hereda, no se repite
                if (heredados.has(campoSeguro(aCamel(nombre, 'campo')))) return;
                const campo = reservarCampo(c, aCamel(nombre, 'campo'));
                const columna = reservarColumna(c, aSnake(nombre));
                c.campos.push({ campo, columna, java, esEnum: !!esEnum, original: nombre });
            });
        });

    // Inversas: si la clase destino no es persistible no hay lista
    const entidades = clases.filter(esPersistible);
    const enums = clases.filter((c) => c.estereotipo === 'enum');

    return { entidades, enums, porId, advertencias };
};

module.exports = {
    construirModelo,
    parsearEtiqueta,
    parsearAtributo,
    tipoJava,
    esMuchos,
    aSnake,
    aCamel,
    identificador,
    capitalizar,
    minusculaInicial,
    quitarAcentos
};
