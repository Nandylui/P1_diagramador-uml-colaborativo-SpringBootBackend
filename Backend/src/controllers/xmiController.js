// src/controllers/xmiController.js
// Exportar / importar diagramas en formato XMI 2.1 compatible con Enterprise Architect.
//
// Se exporta:
//  - Clases, clases abstractas, interfaces y enumeraciones
//  - Atributos con tipo y visibilidad reales
//  - Métodos con parámetros, tipo de retorno y visibilidad
//  - Asociación, agregación, composición (con multiplicidad y roles), generalización,
//    realización y dependencia
//  - Clases intermedias de relaciones N:M: la asociación (con su propio id) se marca en EA
//    como "asociación con clase" (subtype="Class", associationclass=<id de la clase>)
//  - Posiciones de las clases en el diagrama

const multer = require('multer');
const xml2js = require('xml2js');
const { errorArchivo } = require('../middlewares/seguridad');

// Solo archivos .xmi / .xml de hasta 5 MB
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        if (/\.(xmi|xml)$/i.test(file.originalname || '')) return cb(null, true);
        cb(errorArchivo('Formato no compatible. Sube un archivo .xmi o .xml.'));
    },
});

// ============================================================================
// UTILIDADES
// ============================================================================
const esc = (valor) =>
    String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

const VISIBILIDAD = { '+': 'public', '-': 'private', '#': 'protected', '~': 'package' };
const SIMBOLO = { public: '+', private: '-', protected: '#', package: '~' };
const SCOPE_EA = { public: 'Public', private: 'Private', protected: 'Protected', package: 'Package' };

// "<<interface>>\nPersona" -> { estereotipo: 'interface', nombre: 'Persona' }
const parsearEtiqueta = (label) => {
    const texto = String(label || '').trim();
    const m = texto.match(/^<<\s*([^>]+?)\s*>>\s*\n?\s*([\s\S]*)$/);
    if (!m) return { estereotipo: 'class', nombre: texto || 'Clase' };
    const est = m[1].toLowerCase();
    let estereotipo = 'class';
    if (est.startsWith('interface')) estereotipo = 'interface';
    else if (est.startsWith('abstract')) estereotipo = 'abstract';
    else if (est.startsWith('enum')) estereotipo = 'enum';
    return { estereotipo, nombre: m[2].trim() || 'Clase' };
};

// "- precio: double" -> { visibilidad: 'private', nombre: 'precio', tipo: 'double' }
const parsearAtributo = (texto) => {
    let t = String(texto || '').trim();
    let visibilidad = 'public';
    if (VISIBILIDAD[t.charAt(0)]) {
        visibilidad = VISIBILIDAD[t.charAt(0)];
        t = t.slice(1).trim();
    }
    t = t.replace(/=.*$/, '').trim();
    const idx = t.indexOf(':');
    return {
        visibilidad,
        nombre: (idx >= 0 ? t.slice(0, idx) : t).trim(),
        tipo: (idx >= 0 ? t.slice(idx + 1) : '').trim()
    };
};

// "+ calcular(a: int, b: int): double" -> { visibilidad, nombre, parametros: [{nombre,tipo}], retorno }
const parsearMetodo = (texto) => {
    let t = String(texto || '').trim();
    let visibilidad = 'public';
    if (VISIBILIDAD[t.charAt(0)]) {
        visibilidad = VISIBILIDAD[t.charAt(0)];
        t = t.slice(1).trim();
    }
    const abre = t.indexOf('(');
    const cierra = t.lastIndexOf(')');
    if (abre === -1 || cierra === -1 || cierra < abre) {
        const [nombre, retorno] = t.split(':').map((s) => (s || '').trim());
        return { visibilidad, nombre, parametros: [], retorno: retorno || 'void' };
    }
    const nombre = t.slice(0, abre).trim();
    const params = t.slice(abre + 1, cierra).trim();
    const resto = t.slice(cierra + 1).trim();
    const retorno = resto.startsWith(':') ? resto.slice(1).trim() : '';
    const parametros = params
        ? params.split(',').map((p, i) => {
              const [n, tipo] = p.split(':').map((s) => (s || '').trim());
              return { nombre: n || `p${i}`, tipo: tipo || '' };
          })
        : [];
    return { visibilidad, nombre, parametros, retorno: retorno || 'void' };
};

const separarMultiplicidad = (mult) => {
    const m = String(mult || '').trim();
    if (!m) return null;
    if (m.includes('..')) {
        const [lower, upper] = m.split('..');
        return { lower: lower.trim() || '0', upper: upper.trim() || '*' };
    }
    if (m === '*' || m.toLowerCase() === 'n') return { lower: '0', upper: '*' };
    return { lower: m, upper: m };
};

const RELACIONES = {
    Asociación: { eaType: 'Association', agregacion: 'none' },
    Agregación: { eaType: 'Aggregation', agregacion: 'shared' },
    Composición: { eaType: 'Aggregation', agregacion: 'composite' }
};

// ============================================================================
// EXPORTAR
// ============================================================================
// Tamaño aproximado con el que EA dibuja una clase (según su contenido)
const tamanoEnEA = (nodo, nombre) => {
    const atributos = nodo.data.atributos || [];
    const metodos = nodo.data.metodos || [];
    const textos = [nombre, ...atributos.map((a) => `${a}: String`), ...metodos.map((m) => `${m}: void`)];
    const largo = Math.max(...textos.map((x) => String(x).length), 8);
    return {
        ancho: Math.min(360, Math.max(130, Math.round(largo * 6.5 + 40))),
        alto: 40 + 16 * Math.max(1, atributos.length) + 16 * Math.max(1, metodos.length) + 12
    };
};

const ESCALAS_EA = [0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1];
const MARGEN_EA = 30;

const calcularGeometriaEA = (clases, parsearEtiqueta) => {
    if (clases.length === 0) return { escala: 1, cajas: [] };
    const pos = clases.map((n, i) => ({
        x: Number.isFinite(n.position?.x) ? n.position.x : (i % 4) * 300,
        y: Number.isFinite(n.position?.y) ? n.position.y : Math.floor(i / 4) * 250
    }));
    const tam = clases.map((n) => tamanoEnEA(n, parsearEtiqueta(n.data.label).nombre));
    const minX = Math.min(...pos.map((p) => p.x));
    const minY = Math.min(...pos.map((p) => p.y));

    // Pares que ya se tocaban en la pizarra no cuentan
    const cajaPizarra = (i) => ({ x: pos[i].x, y: pos[i].y, w: clases[i].width || 200, h: clases[i].height || 150 });
    const seTocan = (a, b, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
    const yaJuntas = new Set();
    for (let i = 0; i < clases.length; i++)
        for (let j = i + 1; j < clases.length; j++)
            if (seTocan(cajaPizarra(i), cajaPizarra(j))) yaJuntas.add(`${i}-${j}`);

    const armar = (escala) => clases.map((_, i) => ({
        left: Math.round((pos[i].x - minX) * escala) + 50,
        top: Math.round((pos[i].y - minY) * escala) + 50,
        ancho: tam[i].ancho,
        alto: tam[i].alto
    }));
    const caja = (c) => ({ x: c.left, y: c.top, w: c.ancho, h: c.alto });

    for (const escala of ESCALAS_EA) {
        const cajas = armar(escala);
        let ok = true;
        for (let i = 0; i < cajas.length && ok; i++)
            for (let j = i + 1; j < cajas.length && ok; j++)
                if (!yaJuntas.has(`${i}-${j}`) && seTocan(caja(cajas[i]), caja(cajas[j]), MARGEN_EA)) ok = false;
        if (ok) return { escala, cajas };
    }
    return { escala: 1, cajas: armar(1) };
};

const exportarXMI = async (req, res) => {
    try {
        const { nodes, edges = [] } = req.body;

        if (!nodes || nodes.length === 0) {
            return res.status(400).json({ error: 'El diagrama está vacío' });
        }

        const clasesUML = nodes.filter((n) => n.type === 'umlClass' && n.data);
        const relaciones = (edges || []).filter((e) => e.type !== 'associativeLink');
        const enlaces = (edges || []).filter((e) => e.type === 'associativeLink');

        // Hexadecimal de 8 caracteres para los objetos visuales (EA lo exige en DUID)
        const genDuid = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0').toUpperCase();

        const idMap = {};
        clasesUML.forEach((nodo, i) => {
            idMap[nodo.id] = `EAID_CLS_${String(nodo.id).replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}_${i}`;
        });

        // Clase intermedia (asociativa) -> relación N:M a la que pertenece
        const asociativaDeRelacion = {}; // edgeId -> nodoId
        const relacionDeAsociativa = {}; // nodoId -> edge
        enlaces.forEach((enlace) => {
            const rel =
                relaciones.find((e) => e.id === enlace.data?.asociacionId) ||
                relaciones.find((e) => e.source === enlace.data?.originalSource && e.target === enlace.data?.originalTarget);
            if (rel && idMap[enlace.source] && !relacionDeAsociativa[enlace.source] && !asociativaDeRelacion[rel.id]) {
                asociativaDeRelacion[rel.id] = enlace.source;
                relacionDeAsociativa[enlace.source] = rel;
            }
        });

        let modelo = '';
        let elementosExt = '';
        let conectoresExt = '';
        let elementosDiagrama = '';
        let localId = 1;

        // Extremos (memberEnd/ownedEnd) de una asociación
        const extremosAsociacion = (edge, assocId) => {
            const conf = RELACIONES[edge.data?.label] || RELACIONES['Asociación'];
            const sourceId = idMap[edge.source];
            const targetId = idMap[edge.target];
            const extremo = (sufijo, tipoId, mult, rol, agregacion) => {
                const m = separarMultiplicidad(mult);
                let x = `        <ownedEnd xmi:type="uml:Property" xmi:id="${assocId}_${sufijo}" name="${esc(rol)}" type="${tipoId}" association="${assocId}" aggregation="${agregacion}">\n`;
                if (m) {
                    x += `          <lowerValue xmi:type="uml:LiteralInteger" xmi:id="${assocId}_${sufijo}_lower" value="${esc(m.lower === '*' ? '0' : m.lower)}"/>\n`;
                    x += `          <upperValue xmi:type="uml:LiteralUnlimitedNatural" xmi:id="${assocId}_${sufijo}_upper" value="${esc(m.upper === '*' ? '-1' : m.upper)}"/>\n`;
                }
                x += `        </ownedEnd>\n`;
                return x;
            };
            // En UML la agregación se marca en el extremo del "todo" (origen, donde está el rombo)
            let x = `        <memberEnd xmi:idref="${assocId}_src"/>\n`;
            x += `        <memberEnd xmi:idref="${assocId}_tgt"/>\n`;
            x += extremo('src', sourceId, edge.data?.fromMultiplicity, edge.data?.fromRole, conf.agregacion);
            x += extremo('tgt', targetId, edge.data?.toMultiplicity, edge.data?.toRole, 'none');
            return x;
        };

        const conectorAsociacion = (edge, assocId, associationClassId) => {
            const conf = RELACIONES[edge.data?.label] || RELACIONES['Asociación'];
            const sourceId = idMap[edge.source];
            const targetId = idMap[edge.target];
            const src = edge.data?.fromMultiplicity ? ` multiplicity="${esc(edge.data.fromMultiplicity)}"` : '';
            const tgt = edge.data?.toMultiplicity ? ` multiplicity="${esc(edge.data.toMultiplicity)}"` : '';
            const rolSrc = edge.data?.fromRole ? `<role name="${esc(edge.data.fromRole)}" visibility="Public"/>` : '';
            const rolTgt = edge.data?.toRole ? `<role name="${esc(edge.data.toRole)}" visibility="Public"/>` : '';
            let x = `        <connector xmi:idref="${assocId}">\n`;
            x += `          <source xmi:idref="${sourceId}"><model ea_localid="${localId++}" type="Class"/>${rolSrc}<type${src} aggregation="${conf.agregacion}"/></source>\n`;
            x += `          <target xmi:idref="${targetId}"><model ea_localid="${localId++}" type="Class"/>${rolTgt}<type${tgt} aggregation="none"/></target>\n`;
            let subtipo = '';
            if (conf.agregacion !== 'none') subtipo = ` subtype="${conf.agregacion === 'composite' ? 'Strong' : 'Weak'}"`;
            else if (associationClassId) subtipo = ' subtype="Class"';
            x += `          <properties ea_type="${conf.eaType}" direction="Unspecified"${subtipo}/>\n`;
            if (associationClassId) x += `          <extendedProperties associationclass="${associationClassId}"/>\n`;
            x += `        </connector>\n`;
            return x;
        };

        // --- DISTRIBUCIÓN EN EA ---
        // La pizarra trabaja a otra escala que EA: copiando las coordenadas tal cual, en EA al
        // 100% el diagrama se veía enorme. Se reduce la distancia entre clases (la menor escala
        // que no encime ninguna clase), cada clase toma el tamaño de su contenido y el diagrama
        // empieza arriba a la izquierda. La escala se guarda en el archivo para importarlo igual.
        const geometriaEA = calcularGeometriaEA(clasesUML, parsearEtiqueta);

        // --- CLASES ---
        clasesUML.forEach((nodo, indice) => {
            const { estereotipo, nombre } = parsearEtiqueta(nodo.data.label);
            const classId = idMap[nodo.id];
            let tipoUml = 'uml:Class';
            if (estereotipo === 'interface') tipoUml = 'uml:Interface';
            else if (estereotipo === 'enum') tipoUml = 'uml:Enumeration';
            const abstracta = estereotipo === 'abstract' || estereotipo === 'interface';

            modelo += `      <packagedElement xmi:type="${tipoUml}" xmi:id="${classId}" name="${esc(nombre)}" visibility="public"${abstracta ? ' isAbstract="true"' : ''}>\n`;

            // Generalizaciones (el origen hereda del destino)
            relaciones
                .filter((e) => e.source === nodo.id && e.data?.label === 'Generalización' && idMap[e.target])
                .forEach((e, i) => {
                    modelo += `        <generalization xmi:type="uml:Generalization" xmi:id="EAID_GEN_${classId}_${i}" general="${idMap[e.target]}"/>\n`;
                });

            let attrsExt = '';
            let opsExt = '';

            if (estereotipo === 'enum') {
                (nodo.data.atributos || []).forEach((attr, i) => {
                    const { nombre: literal } = parsearAtributo(attr);
                    if (!literal) return;
                    const litId = `${classId}_LIT_${i}`;
                    modelo += `        <ownedLiteral xmi:type="uml:EnumerationLiteral" xmi:id="${litId}" name="${esc(literal)}"/>\n`;
                    attrsExt += `          <attribute xmi:idref="${litId}" name="${esc(literal)}" scope="Public">\n`;
                    attrsExt += `            <properties type="" position="${i}"/>\n`;
                    attrsExt += `            <stereotype stereotype="enum"/>\n`;
                    attrsExt += `          </attribute>\n`;
                });
            } else {
                (nodo.data.atributos || []).forEach((attr, i) => {
                    const a = parsearAtributo(attr);
                    if (!a.nombre) return;
                    const attrId = `${classId}_ATTR_${i}`;
                    const tipo = a.tipo || 'String';
                    modelo += `        <ownedAttribute xmi:type="uml:Property" xmi:id="${attrId}" name="${esc(a.nombre)}" visibility="${a.visibilidad}" isUnique="true">\n`;
                    modelo += `          <type xmi:idref="EAJava_${esc(tipo.replace(/[^A-Za-z0-9_]/g, '_'))}"/>\n`;
                    modelo += `        </ownedAttribute>\n`;
                    attrsExt += `          <attribute xmi:idref="${attrId}" name="${esc(a.nombre)}" scope="${SCOPE_EA[a.visibilidad]}">\n`;
                    attrsExt += `            <properties type="${esc(tipo)}" position="${i}"/>\n`;
                    attrsExt += `          </attribute>\n`;
                });
            }

            (nodo.data.metodos || []).forEach((metodo, i) => {
                const m = parsearMetodo(metodo);
                if (!m.nombre) return;
                const opId = `${classId}_OP_${i}`;
                modelo += `        <ownedOperation xmi:type="uml:Operation" xmi:id="${opId}" name="${esc(m.nombre)}" visibility="${m.visibilidad}">\n`;
                m.parametros.forEach((p, j) => {
                    modelo += `          <ownedParameter xmi:type="uml:Parameter" xmi:id="${opId}_P${j}" name="${esc(p.nombre)}" direction="in">\n`;
                    if (p.tipo) modelo += `            <type xmi:idref="EAJava_${esc(p.tipo.replace(/[^A-Za-z0-9_]/g, '_'))}"/>\n`;
                    modelo += `          </ownedParameter>\n`;
                });
                modelo += `          <ownedParameter xmi:type="uml:Parameter" xmi:id="${opId}_RET" name="return" direction="return">\n`;
                modelo += `            <type xmi:idref="EAJava_${esc(m.retorno.replace(/[^A-Za-z0-9_]/g, '_'))}"/>\n`;
                modelo += `          </ownedParameter>\n`;
                modelo += `        </ownedOperation>\n`;

                opsExt += `          <operation xmi:idref="${opId}" name="${esc(m.nombre)}" scope="${SCOPE_EA[m.visibilidad]}">\n`;
                opsExt += `            <type type="${esc(m.retorno)}"/>\n`;
                if (m.parametros.length) {
                    opsExt += `            <parameters>\n`;
                    m.parametros.forEach((p, j) => {
                        opsExt += `              <parameter xmi:idref="${opId}_P${j}"><properties type="${esc(p.tipo)}" pos="${j}"/></parameter>\n`;
                    });
                    opsExt += `            </parameters>\n`;
                }
                opsExt += `          </operation>\n`;
            });

            modelo += `      </packagedElement>\n`;

            const tipoExt = tipoUml;
            elementosExt += `      <element xmi:idref="${classId}" xmi:type="${tipoExt}" name="${esc(nombre)}" scope="public">\n`;
            elementosExt += `        <properties sType="${estereotipo === 'interface' ? 'Interface' : estereotipo === 'enum' ? 'Enumeration' : 'Class'}" isAbstract="${abstracta}"${estereotipo === 'enum' ? ' stereotype="enumeration"' : ''}/>\n`;
            if (attrsExt) elementosExt += `        <attributes>\n${attrsExt}        </attributes>\n`;
            if (opsExt) elementosExt += `        <operations>\n${opsExt}        </operations>\n`;
            elementosExt += `      </element>\n`;

            const { left, top, ancho, alto } = geometriaEA.cajas[indice];
            elementosDiagrama += `        <element geometry="Left=${left};Top=${top};Right=${left + ancho};Bottom=${top + alto};" subject="${classId}" seqno="${indice + 1}" style="DUID=${genDuid()};"/>\n`;
        });

        // --- RELACIONES ---
        relaciones.forEach((edge, index) => {
            const sourceId = idMap[edge.source];
            const targetId = idMap[edge.target];
            if (!sourceId || !targetId) return;

            const etiqueta = edge.data?.label || 'Asociación';
            const relId = `EAID_REL_${index}`;

            if (etiqueta === 'Generalización') {
                // El elemento uml:Generalization ya va dentro de la clase hija
                conectoresExt += `        <connector xmi:idref="${relId}">\n`;
                conectoresExt += `          <source xmi:idref="${sourceId}"><model ea_localid="${localId++}" type="Class"/></source>\n`;
                conectoresExt += `          <target xmi:idref="${targetId}"><model ea_localid="${localId++}" type="Class"/></target>\n`;
                conectoresExt += `          <properties ea_type="Generalization" direction="Source -&gt; Destination"/>\n`;
                conectoresExt += `        </connector>\n`;
            } else if (etiqueta === 'Dependencia' || etiqueta === 'Realización') {
                const umlT = etiqueta === 'Realización' ? 'uml:Realization' : 'uml:Dependency';
                const eaT = etiqueta === 'Realización' ? 'Realisation' : 'Dependency';
                modelo += `      <packagedElement xmi:type="${umlT}" xmi:id="${relId}" client="${sourceId}" supplier="${targetId}"/>\n`;
                conectoresExt += `        <connector xmi:idref="${relId}">\n`;
                conectoresExt += `          <source xmi:idref="${sourceId}"><model ea_localid="${localId++}" type="Class"/></source>\n`;
                conectoresExt += `          <target xmi:idref="${targetId}"><model ea_localid="${localId++}" type="Class"/></target>\n`;
                conectoresExt += `          <properties ea_type="${eaT}" direction="Source -&gt; Destination"/>\n`;
                conectoresExt += `        </connector>\n`;
            } else {
                modelo += `      <packagedElement xmi:type="uml:Association" xmi:id="${relId}" visibility="public">\n`;
                modelo += extremosAsociacion(edge, relId);
                modelo += `      </packagedElement>\n`;
                // Si tiene clase intermedia, EA la enlaza como "asociación con clase"
                const claseAsociativa = asociativaDeRelacion[edge.id] ? idMap[asociativaDeRelacion[edge.id]] : null;
                conectoresExt += conectorAsociacion(edge, relId, claseAsociativa);
            }
        });

        const fecha = new Date().toISOString().slice(0, 19).replace('T', ' ');
        let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
        xml += `<!-- Diagramador UML: escala=${geometriaEA.escala} -->\n`;
        xml += `<xmi:XMI xmi:version="2.1" xmlns:uml="http://schema.omg.org/spec/UML/2.1" xmlns:xmi="http://schema.omg.org/spec/XMI/2.1">\n`;
        xml += `  <xmi:Documentation exporter="Enterprise Architect" exporterVersion="6.5"/>\n`;
        xml += `  <uml:Model xmi:type="uml:Model" name="EA_Model" xmi:id="EAID_MODEL_1" visibility="public">\n`;
        xml += `    <packagedElement xmi:type="uml:Package" xmi:id="EAID_PKG_1" name="ModeloDiagramador" visibility="public">\n`;
        xml += modelo;
        xml += `    </packagedElement>\n`;
        xml += `  </uml:Model>\n`;
        xml += `  <xmi:Extension extender="Enterprise Architect" extenderID="6.5">\n`;
        xml += `    <elements>\n`;
        xml += `      <element xmi:idref="EAID_PKG_1" xmi:type="uml:Package" name="ModeloDiagramador" scope="public"/>\n`;
        xml += elementosExt;
        xml += `    </elements>\n`;
        if (conectoresExt) xml += `    <connectors>\n${conectoresExt}    </connectors>\n`;
        xml += `    <diagrams>\n`;
        xml += `      <diagram xmi:id="EAID_DIAG_1">\n`;
        xml += `        <model package="EAID_PKG_1" localID="1" owner="EAID_PKG_1"/>\n`;
        xml += `        <properties name="ModeloDiagramador" type="Logical"/>\n`;
        xml += `        <project author="Diagramador UML" version="1.0" created="${fecha}" modified="${fecha}"/>\n`;
        xml += `        <style1 value="ShowPrivate=1;ShowProtected=1;ShowPublic=1;HideRelationships=0;Locked=0;Border=1;HighlightForeign=1;PackageContents=1;SequenceNotes=0;ScalePrintImage=0;PPgs.cx=1;PPgs.cy=1;DocSize.cx=850;DocSize.cy=1098;ShowDetails=0;Orientation=P;Zoom=100;ShowTags=0;OpParams=1;VisibleAttributeDetail=0;ShowOpRetType=1;ShowIcons=1;CollabNums=0;HideProps=0;ShowReqs=0;ShowCons=0;PaperSize=1;HideParents=0;UseAlias=0;HideAtts=0;HideOps=0;HideStereo=0;HideElemStereo=0;ShowTests=0;ShowMaint=0;ConnectorNotation=UML 2.1;ExplicitNavigability=0;ShowShape=1;AdvancedElementProps=1;AdvancedFeatureProps=1;AdvancedConnectorProps=1;m_bElementClassifier=1;ShowNotes=0;SuppressBrackets=0;SuppConnectorLabels=0;PrintPageHeadFoot=0;ShowAsList=0;"/>\n`;
        xml += `        <style2 value="SaveTag=6C86208B;"/>\n`;
        xml += `        <elements>\n${elementosDiagrama}        </elements>\n`;
        xml += `      </diagram>\n`;
        xml += `    </diagrams>\n`;
        xml += `  </xmi:Extension>\n`;
        xml += `</xmi:XMI>`;

        res.setHeader('Content-Type', 'application/xml');
        res.setHeader('Content-Disposition', 'attachment; filename=diagrama.xmi');
        return res.status(200).send(xml);
    } catch (error) {
        console.error('Error al exportar:', error);
        res.status(500).json({ error: 'Error al exportar a XMI' });
    }
};

// ============================================================================
// IMPORTAR
// ============================================================================
const attrs = (obj) => (obj && obj.$) || {};
const lista = (valor) => (Array.isArray(valor) ? valor : valor ? [valor] : []);

// "EAJava_int" -> "int"; "EAnone_String" -> "String"
const limpiarTipo = (idref) => {
    if (!idref) return '';
    const s = String(idref);
    const m = s.match(/^EA[A-Za-z]*_(.+)$/);
    if (m) return m[1];
    if (/^https?:/.test(s)) return s.split('#').pop();
    return s;
};

const leerMultiplicidad = (extremo) => {
    const lower = attrs(lista(extremo.lowerValue)[0]).value;
    let upper = attrs(lista(extremo.upperValue)[0]).value;
    if (upper === '-1') upper = '*';
    if (lower === undefined && upper === undefined) return '';
    if (lower !== undefined && upper !== undefined) {
        return lower === upper ? lower : `${lower}..${upper}`;
    }
    return lower !== undefined ? lower : upper;
};

// Tamaño aproximado de una clase en la pizarra (fuente monoespaciada de 12 px)
const tamanoEnPizarra = (nodo) => {
    const nombre = String(nodo.data.label || '').replace(/^<<[^>]*>>\s*\n?/, '');
    const atributos = nodo.data.atributos || [];
    const metodos = nodo.data.metodos || [];
    const largo = Math.max(...[...atributos, ...metodos].map((x) => String(x).length), 0);
    return {
        w: Math.max(200, Math.round(largo * 7.3 + 34), Math.round(nombre.length * 8.5 + 30)),
        h: 44 + Math.max(40, 26 + 16 * atributos.length) + Math.max(40, 26 + 16 * metodos.length)
    };
};

// Las clases de EA son más chicas que las de la pizarra: con las coordenadas de EA tal cual
// quedaban encimadas. Se busca la menor escala que mantiene la misma distribución de EA sin
// que ninguna clase choque con otra (dejando un margen entre ellas).
const distribuirComoEnEA = (nodos, geoPorNodo) => {
    const conGeo = nodos.filter((n) => geoPorNodo[n.id]);
    if (conGeo.length === 0) return;
    const minX = Math.min(...conGeo.map((n) => geoPorNodo[n.id].x));
    const minY = Math.min(...conGeo.map((n) => geoPorNodo[n.id].y));
    const tam = conGeo.map(tamanoEnPizarra);
    const MARGEN = 40;
    const seTocan = (a, b, m) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

    // Clases que ya estaban encimadas en EA no se tienen en cuenta
    const yaJuntas = new Set();
    for (let i = 0; i < conGeo.length; i++)
        for (let j = i + 1; j < conGeo.length; j++) {
            const a = geoPorNodo[conGeo[i].id];
            const b = geoPorNodo[conGeo[j].id];
            if (a.w && b.w && seTocan(a, b, 0)) yaJuntas.add(`${i}-${j}`);
        }

    const armar = (s) => conGeo.map((n, i) => ({
        x: Math.round((geoPorNodo[n.id].x - minX) * s) + 100,
        y: Math.round((geoPorNodo[n.id].y - minY) * s) + 100,
        w: tam[i].w,
        h: tam[i].h
    }));

    let elegidas = null;
    for (let s = 1; s <= 4.001 && !elegidas; s += 0.1) {
        const cajas = armar(s);
        let ok = true;
        for (let i = 0; i < cajas.length && ok; i++)
            for (let j = i + 1; j < cajas.length && ok; j++)
                if (!yaJuntas.has(`${i}-${j}`) && seTocan(cajas[i], cajas[j], MARGEN)) ok = false;
        if (ok) elegidas = cajas;
    }
    if (!elegidas) elegidas = armar(4);
    conGeo.forEach((n, i) => {
        n.position = { x: elegidas[i].x, y: elegidas[i].y };
    });
};

const importarXMI = async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No se subió ningún archivo' });

    try {
        const xml = req.file.buffer.toString('utf8');
        const parser = new xml2js.Parser({ explicitArray: true });
        const result = await parser.parseStringPromise(xml);
        const raiz = result['xmi:XMI'] || result['uml:Model'] || result;

        const nodos = [];
        const aristas = [];
        const idMap = {}; // id XMI -> id React Flow
        const tipoPorId = {}; // id XMI de una clase -> nombre (para tipos que apuntan a clases)
        const sello = Date.now();
        let contador = 0;
        const nuevoId = (prefijo) => `${prefijo}-${sello}-${contador++}`;

        // ---------- 1. Información de la extensión de EA ----------
        const geoMap = {};
        const tiposAtributoExt = {}; // attrId -> type
        const tipoRetornoExt = {}; // opId -> type
        const tiposParametroExt = {}; // paramId -> type
        const conectoresExt = {}; // connectorId -> datos
        const extension = lista(raiz['xmi:Extension'])[0];

        if (extension) {
            lista(extension.elements).forEach((bloque) => {
                lista(bloque.element).forEach((el) => {
                    lista(el.attributes).forEach((b) =>
                        lista(b.attribute).forEach((a) => {
                            const t = attrs(lista(a.properties)[0]).type;
                            if (t) tiposAtributoExt[attrs(a)['xmi:idref']] = t;
                        })
                    );
                    lista(el.operations).forEach((b) =>
                        lista(b.operation).forEach((o) => {
                            const t = attrs(lista(o.type)[0]).type;
                            if (t) tipoRetornoExt[attrs(o)['xmi:idref']] = t;
                            lista(o.parameters).forEach((pb) =>
                                lista(pb.parameter).forEach((p) => {
                                    const tp = attrs(lista(p.properties)[0]).type;
                                    if (tp) tiposParametroExt[attrs(p)['xmi:idref']] = tp;
                                })
                            );
                        })
                    );
                });
            });

            lista(extension.connectors).forEach((bloque) => {
                lista(bloque.connector).forEach((c) => {
                    const src = lista(c.source)[0] || {};
                    const tgt = lista(c.target)[0] || {};
                    const props = attrs(lista(c.properties)[0]);
                    const ext = attrs(lista(c.extendedProperties)[0]);
                    conectoresExt[attrs(c)['xmi:idref']] = {
                        source: attrs(src)['xmi:idref'],
                        target: attrs(tgt)['xmi:idref'],
                        srcMult: attrs(lista(src.type)[0]).multiplicity || '',
                        tgtMult: attrs(lista(tgt.type)[0]).multiplicity || '',
                        srcAgg: attrs(lista(src.type)[0]).aggregation || 'none',
                        tgtAgg: attrs(lista(tgt.type)[0]).aggregation || 'none',
                        srcRol: attrs(lista(src.role)[0]).name || '',
                        tgtRol: attrs(lista(tgt.role)[0]).name || '',
                        eaType: props.ea_type || 'Association',
                        subtype: props.subtype || '',
                        associationClass: ext.associationclass || ''
                    };
                });
            });

            lista(extension.diagrams).forEach((bloque) =>
                lista(bloque.diagram).forEach((d) =>
                    lista(d.elements).forEach((eb) =>
                        lista(eb.element).forEach((e) => {
                            const a = attrs(e);
                            const left = /Left=(-?\d+)/i.exec(a.geometry || '');
                            const top = /Top=(-?\d+)/i.exec(a.geometry || '');
                            const right = /Right=(-?\d+)/i.exec(a.geometry || '');
                            const bottom = /Bottom=(-?\d+)/i.exec(a.geometry || '');
                            if (left && top && a.subject && !geoMap[a.subject]) {
                                const x = parseInt(left[1], 10);
                                const y = Math.abs(parseInt(top[1], 10));
                                geoMap[a.subject] = {
                                    x,
                                    y,
                                    w: right ? Math.abs(parseInt(right[1], 10) - x) : 0,
                                    h: bottom ? Math.abs(Math.abs(parseInt(bottom[1], 10)) - y) : 0
                                };
                            }
                        })
                    )
                )
            );
        }

        // ---------- 2. Recorrer el modelo (paquetes anidados) ----------
        const elementos = [];
        const recorrer = (obj) => {
            if (!obj || typeof obj !== 'object') return;
            lista(obj.packagedElement).forEach((el) => {
                elementos.push(el);
                if (attrs(el)['xmi:type'] === 'uml:Package') recorrer(el);
            });
        };
        lista(raiz['uml:Model']).forEach(recorrer);
        if (elementos.length === 0) recorrer(raiz);

        const esClasificador = (t) => ['uml:Class', 'uml:Interface', 'uml:Enumeration', 'uml:AssociationClass'].includes(t);

        elementos.forEach((el) => {
            const a = attrs(el);
            const esTipo = ['uml:PrimitiveType', 'uml:DataType'].includes(a['xmi:type']);
            if ((esClasificador(a['xmi:type']) || esTipo) && a.name) tipoPorId[a['xmi:id']] = a.name;
        });

        const tipoDe = (prop, idExt) => {
            const a = attrs(prop);
            let tipo = a.type || attrs(lista(prop.type)[0])['xmi:idref'] || attrs(lista(prop.type)[0]).href || '';
            if (tipoPorId[tipo]) return tipoPorId[tipo];
            tipo = limpiarTipo(tipo);
            return tiposAtributoExt[idExt] || tipo || 'String';
        };

        // ---------- 3. Clases ----------
        let indiceClase = 0;
        const escalaPropia = /Diagramador UML: escala=([\d.]+)/.exec(xml);
        const escala = escalaPropia ? parseFloat(escalaPropia[1]) : NaN;
        // Archivos exportados por esta herramienta: se deshace la escala guardada.
        // Los demás (EA, o versiones anteriores) se distribuyen al final según el tamaño
        // real de las clases en la pizarra (ver distribuirComoEnEA).
        const conEscalaPropia = escala > 0 && escala <= 1;
        const factorX = conEscalaPropia ? 1 / escala : 1;
        const factorY = conEscalaPropia ? 1 / escala : 1;
        const geoPorNodo = {};

        elementos.forEach((el) => {
            const a = attrs(el);
            const tipoXmi = a['xmi:type'];
            if (!esClasificador(tipoXmi) || !a.name) return;

            const xmiId = a['xmi:id'];
            const rfId = nuevoId('nodo');
            idMap[xmiId] = rfId;

            let posicion;
            if (geoMap[xmiId]) {
                posicion = { x: Math.round(geoMap[xmiId].x * factorX), y: Math.round(geoMap[xmiId].y * factorY) };
                geoPorNodo[rfId] = geoMap[xmiId];
            } else {
                const col = indiceClase % 4;
                const fila = Math.floor(indiceClase / 4);
                posicion = { x: 100 + col * 320, y: 100 + fila * 260 };
            }
            indiceClase++;

            let label = a.name;
            if (tipoXmi === 'uml:Interface') label = `<<interface>>\n${a.name}`;
            else if (tipoXmi === 'uml:Enumeration') label = `<<enumeration>>\n${a.name}`;
            else if (a.isAbstract === 'true') label = `<<abstract>>\n${a.name}`;

            const atributos = [];
            if (tipoXmi === 'uml:Enumeration') {
                lista(el.ownedLiteral).forEach((lit) => {
                    if (attrs(lit).name) atributos.push(attrs(lit).name);
                });
            }
            lista(el.ownedAttribute).forEach((prop) => {
                const p = attrs(prop);
                // Los extremos de asociación no son atributos
                if (!p.name || p.association) return;
                const simbolo = SIMBOLO[p.visibility] || '+';
                atributos.push(`${simbolo} ${p.name}: ${tipoDe(prop, p['xmi:id'])}`);
            });

            const metodos = [];
            lista(el.ownedOperation).forEach((op) => {
                const o = attrs(op);
                if (!o.name) return;
                const simbolo = SIMBOLO[o.visibility] || '+';
                let retorno = tipoRetornoExt[o['xmi:id']] || '';
                const params = [];
                lista(op.ownedParameter).forEach((par) => {
                    const pa = attrs(par);
                    const tipo = tiposParametroExt[pa['xmi:id']] || (() => {
                        const t = pa.type || attrs(lista(par.type)[0])['xmi:idref'] || '';
                        return tipoPorId[t] || limpiarTipo(t);
                    })();
                    if (pa.direction === 'return') {
                        if (!retorno) retorno = tipo;
                    } else {
                        params.push(tipo ? `${pa.name}: ${tipo}` : pa.name);
                    }
                });
                metodos.push(`${simbolo} ${o.name}(${params.join(', ')}): ${retorno || 'void'}`);
            });

            nodos.push({ id: rfId, type: 'umlClass', position: posicion, data: { label, atributos, metodos } });

            // Generalizaciones e implementaciones anidadas
            lista(el.generalization).forEach((g) => {
                if (attrs(g).general) {
                    aristas.push({ _origenXmi: xmiId, _destinoXmi: attrs(g).general, etiqueta: 'Generalización' });
                }
            });
            lista(el.interfaceRealization).forEach((r) => {
                const destino = attrs(r).supplier || attrs(r).contract;
                if (destino) aristas.push({ _origenXmi: xmiId, _destinoXmi: destino, etiqueta: 'Realización' });
            });

            // Clase asociativa: también es una asociación
            if (tipoXmi === 'uml:AssociationClass') {
                aristas.push({ _asociativaXmi: xmiId, _elemento: el });
            }
        });

        // ---------- 4. Relaciones ----------
        const procesadas = new Set();
        const relacionDesdeExtremos = (el, xmiId, asociativaXmi) => {
            // Los extremos pueden ser ownedEnd (dentro de la asociación) u ownedAttribute de las clases
            let extremos = lista(el.ownedEnd);
            if (extremos.length < 2) {
                const ids = lista(el.memberEnd).map((m) => attrs(m)['xmi:idref']);
                const encontrados = [];
                elementos.forEach((cl) =>
                    lista(cl.ownedAttribute).forEach((p) => {
                        if (ids.includes(attrs(p)['xmi:id'])) encontrados.push(p);
                    })
                );
                extremos = extremos.concat(encontrados);
            }
            if (extremos.length < 2) return;

            const ext = conectoresExt[xmiId];
            let [e0, e1] = extremos;
            // El extremo "src" del conector EA corresponde al origen
            if (ext && attrs(e0).type !== ext.source && attrs(e1).type === ext.source) [e0, e1] = [e1, e0];
            const origen = attrs(e0).type;
            const destino = attrs(e1).type;
            if (!idMap[origen] || !idMap[destino]) return;

            const agregacion = [attrs(e0).aggregation, attrs(e1).aggregation, ext?.srcAgg, ext?.tgtAgg].find(
                (x) => x && x !== 'none'
            );
            let etiqueta = 'Asociación';
            if (agregacion === 'shared') etiqueta = 'Agregación';
            if (agregacion === 'composite') etiqueta = 'Composición';
            if (ext?.eaType === 'Aggregation' && !agregacion) etiqueta = ext.subtype === 'Strong' ? 'Composición' : 'Agregación';

            const fromMultiplicity = ext?.srcMult || leerMultiplicidad(e0);
            const toMultiplicity = ext?.tgtMult || leerMultiplicidad(e1);
            const fromRole = ext?.srcRol || attrs(e0).name || '';
            const toRole = ext?.tgtRol || attrs(e1).name || '';

            const edgeId = nuevoId('edge');
            aristas.push({
                id: edgeId,
                source: idMap[origen],
                target: idMap[destino],
                type: 'umlEdge',
                data: { label: etiqueta, fromMultiplicity, toMultiplicity, fromRole, toRole }
            });
            procesadas.add(xmiId);

            let asociativa = asociativaXmi || ext?.associationClass;
            // Archivos de la versión anterior apuntaban por error a una de las dos clases
            if (asociativa === origen || asociativa === destino) asociativa = null;
            if (asociativa && idMap[asociativa]) {
                const nodo = nodos.find((n) => n.id === idMap[asociativa]);
                if (nodo) {
                    nodo.data.intermedia = { asociacionId: edgeId, origenId: idMap[origen], destinoId: idMap[destino] };
                }
                aristas.push({
                    id: nuevoId('edge-assoc'),
                    source: idMap[asociativa],
                    target: idMap[destino],
                    type: 'associativeLink',
                    data: { asociacionId: edgeId, originalSource: idMap[origen], originalTarget: idMap[destino] }
                });
            }
        };

        // 4a. Clases asociativas
        aristas
            .filter((x) => x._asociativaXmi)
            .forEach((x) => relacionDesdeExtremos(x._elemento, x._asociativaXmi, x._asociativaXmi));

        // 4b. Asociaciones, dependencias y realizaciones del modelo UML
        elementos.forEach((el) => {
            const a = attrs(el);
            const tipo = a['xmi:type'];
            if (tipo === 'uml:Association') {
                relacionDesdeExtremos(el, a['xmi:id'], null);
            } else if (['uml:Dependency', 'uml:Realization', 'uml:Usage', 'uml:InterfaceRealization'].includes(tipo)) {
                const client = a.client || attrs(lista(el.client)[0])['xmi:idref'];
                const supplier = a.supplier || attrs(lista(el.supplier)[0])['xmi:idref'];
                if (idMap[client] && idMap[supplier]) {
                    aristas.push({
                        id: nuevoId('edge'),
                        source: idMap[client],
                        target: idMap[supplier],
                        type: 'umlEdge',
                        data: {
                            label: tipo.includes('Realization') ? 'Realización' : 'Dependencia',
                            fromMultiplicity: '',
                            toMultiplicity: ''
                        }
                    });
                    procesadas.add(a['xmi:id']);
                }
            }
        });

        // 4c. Conectores que solo están en la extensión de EA
        Object.entries(conectoresExt).forEach(([id, c]) => {
            if (procesadas.has(id) || !idMap[c.source] || !idMap[c.target]) return;
            if (c.eaType === 'Generalization') return; // ya leídas desde el modelo
            let label = 'Asociación';
            if (c.eaType === 'Dependency' || c.eaType === 'Usage') label = 'Dependencia';
            else if (c.eaType === 'Realisation' || c.eaType === 'Realization') label = 'Realización';
            else if ([c.srcAgg, c.tgtAgg].includes('composite')) label = 'Composición';
            else if ([c.srcAgg, c.tgtAgg].includes('shared') || c.eaType === 'Aggregation') label = 'Agregación';
            const edgeId = nuevoId('edge');
            aristas.push({
                id: edgeId,
                source: idMap[c.source],
                target: idMap[c.target],
                type: 'umlEdge',
                data: { label, fromMultiplicity: c.srcMult, toMultiplicity: c.tgtMult, fromRole: c.srcRol, toRole: c.tgtRol }
            });
            if (c.associationClass && idMap[c.associationClass] && c.associationClass !== c.source && c.associationClass !== c.target) {
                const nodo = nodos.find((n) => n.id === idMap[c.associationClass]);
                if (nodo) nodo.data.intermedia = { asociacionId: edgeId, origenId: idMap[c.source], destinoId: idMap[c.target] };
                aristas.push({
                    id: nuevoId('edge-assoc'),
                    source: idMap[c.associationClass],
                    target: idMap[c.target],
                    type: 'associativeLink',
                    data: { asociacionId: edgeId, originalSource: idMap[c.source], originalTarget: idMap[c.target] }
                });
            }
        });

        // Generalizaciones / realizaciones anidadas -> aristas finales
        const edgesFinales = [];
        aristas.forEach((x) => {
            if (x._asociativaXmi) return;
            if (x._origenXmi) {
                if (idMap[x._origenXmi] && idMap[x._destinoXmi]) {
                    edgesFinales.push({
                        id: nuevoId('edge-gen'),
                        source: idMap[x._origenXmi],
                        target: idMap[x._destinoXmi],
                        type: 'umlEdge',
                        data: { label: x.etiqueta, fromMultiplicity: '', toMultiplicity: '' }
                    });
                }
                return;
            }
            edgesFinales.push(x);
        });

        // Archivos antiguos: la clase intermedia "A_B" de una relación N:M se vuelve a enlazar
        const esMuchos = (v) => /[*nm]/i.test(String(v || '')) || (String(v || '').match(/\d+/g) || []).some((n) => +n > 1);
        const nombreNodo = (id) => (nodos.find((n) => n.id === id)?.data.label || '').replace(/^<<[^>]*>>\s*\n?/, '').trim();
        edgesFinales
            .filter((e) => e.type === 'umlEdge' && ['Asociación', 'Agregación', 'Composición'].includes(e.data.label))
            .filter((e) => esMuchos(e.data.fromMultiplicity) && esMuchos(e.data.toMultiplicity))
            .filter((e) => !edgesFinales.some((x) => x.type === 'associativeLink' && x.data.asociacionId === e.id))
            .forEach((e) => {
                const a = nombreNodo(e.source).toLowerCase();
                const b = nombreNodo(e.target).toLowerCase();
                const candidata = nodos.find(
                    (n) =>
                        !n.data.intermedia &&
                        n.id !== e.source &&
                        n.id !== e.target &&
                        [`${a}_${b}`, `${b}_${a}`].includes(nombreNodo(n.id).toLowerCase())
                );
                if (!candidata) return;
                candidata.data.intermedia = { asociacionId: e.id, origenId: e.source, destinoId: e.target };
                edgesFinales.push({
                    id: nuevoId('edge-assoc'),
                    source: candidata.id,
                    target: e.target,
                    type: 'associativeLink',
                    data: { asociacionId: e.id, originalSource: e.source, originalTarget: e.target }
                });
            });

        if (!conEscalaPropia) distribuirComoEnEA(nodos, geoPorNodo);

        res.status(200).json({ mensaje: 'XMI importado', diagrama: { nodes: nodos, edges: edgesFinales } });
    } catch (error) {
        console.error('Error importando XMI:', error);
        res.status(500).json({ error: 'El archivo no tiene un formato XMI válido' });
    }
};

module.exports = { exportarXMI, importarXMI, upload, parsearAtributo, parsearMetodo };
