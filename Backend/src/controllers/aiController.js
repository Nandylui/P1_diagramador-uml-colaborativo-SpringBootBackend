// src/controllers/aiController.js
// Controlador de IA (Google Gemini). Cubre prompt de texto, dictado por voz
// (el navegador transcribe y envía texto a /generar) y escaneo de imágenes.

const { generarContenido, extraerJSON, mensajeAmigable } = require('../services/geminiService');

const PROMPT_EDICION = `Eres un experto en UML 2.5 y en edición de diagramas de clases.

Tu tarea es interpretar las instrucciones del usuario y convertirlas
en OPERACIONES concretas sobre el diagrama UML existente.

Responde SIEMPRE en español y devuelve EXCLUSIVAMENTE JSON válido.
No utilices Markdown ni explicaciones fuera del JSON.

FORMATO OBLIGATORIO:
{
  "operaciones": [
    {
      "accion": "crear_clase",
      "nombre": "Persona",
      "atributos": ["+ nombre: String"],
      "metodos": ["+ saludar(): void"]
    }
  ]
}

ACCIONES PERMITIDAS:

1. crear_clase:
{ "accion": "crear_clase", "id": "nueva_1", "nombre": "NombreClase", "estereotipo": "class", "atributos": [], "metodos": [] }
   "id" es un identificador TEMPORAL que tú eliges (nueva_1, nueva_2, ...). Úsalo en
   crear_relacion cuando relaciones esa clase nueva en la misma respuesta.
   "estereotipo" puede ser "class", "abstract" (clase abstracta), "interface" o "enumeration"
   (en una enumeración los valores van en "atributos", por ejemplo ["PENDIENTE", "PAGADO"]).
   Si el usuario no lo indica usa "class".

2. eliminar_clase:
{ "accion": "eliminar_clase", "nodoId": "ID_REAL_DEL_NODO" }

3. agregar_atributo:
{ "accion": "agregar_atributo", "nodoId": "ID_REAL_DEL_NODO", "atributo": "+ nombre: String" }

4. eliminar_atributo:
{ "accion": "eliminar_atributo", "nodoId": "ID_REAL_DEL_NODO", "atributo": "+ nombre: String" }

5. editar_atributo:
{ "accion": "editar_atributo", "nodoId": "ID_REAL_DEL_NODO", "anterior": "+ nombre: String", "nuevo": "+ nombres: String" }

6. agregar_metodo:
{ "accion": "agregar_metodo", "nodoId": "ID_REAL_DEL_NODO", "metodo": "+ saludar(): void" }

7. eliminar_metodo:
{ "accion": "eliminar_metodo", "nodoId": "ID_REAL_DEL_NODO", "metodo": "+ getNombre(): String" }

8. editar_metodo:
{ "accion": "editar_metodo", "nodoId": "ID_REAL_DEL_NODO", "anterior": "+ getNombre(): String", "nuevo": "+ obtenerNombre(): String" }

9. crear_relacion:
{
  "accion": "crear_relacion",
  "sourceId": "ID_REAL_CLASE_ORIGEN",
  "targetId": "ID_REAL_CLASE_DESTINO",
  "tipo": "association",
  "fromMultiplicity": "1",
  "toMultiplicity": "0..*",
  "fromRole": "",
  "toRole": ""
}
   "tipo": association, aggregation, composition, inheritance, realization o dependency.
   En inheritance el origen es la clase hija; en aggregation/composition el origen es el todo.
   "fromRole"/"toRole" son los nombres de rol opcionales de cada extremo.
   "sourceId"/"targetId": el ID REAL de una clase existente, o el "id" temporal de una
   clase que creas en esta misma respuesta con crear_clase.
   "fromMultiplicity" es el extremo de la clase origen y "toMultiplicity" el de la clase destino.
   Ejemplo: "agrega Categoria relacionada de muchos a 1 con Producto" se responde con
   crear_clase (id "nueva_1", nombre "Categoria") y crear_relacion con
   sourceId "nueva_1", targetId = ID real de Producto, fromMultiplicity "*", toMultiplicity "1".

10. eliminar_relacion:
{ "accion": "eliminar_relacion", "edgeId": "ID_REAL_DE_LA_RELACION" }

REGLAS IMPORTANTES:

- Analiza siempre el diagrama UML actual antes de responder.
- Los nodos y relaciones existentes están identificados por sus IDs.
- Para modificar o eliminar elementos, utiliza los IDs reales proporcionados.
- NUNCA inventes un nodoId ni un edgeId de elementos existentes.
- Si el usuario pide crear una clase Y relacionarla, devuelve SIEMPRE las dos operaciones:
  primero crear_clase (con su "id" temporal) y después crear_relacion usando ese id.
- Si el usuario pide eliminar un método, utiliza eliminar_metodo.
- Si pide eliminar un atributo, utiliza eliminar_atributo.
- Si pide crear una clase, utiliza crear_clase.
- Crear una clase llamada "Padre" NO significa crear automáticamente una clase "Hijo".
- No crees clases ni relaciones que el usuario no haya solicitado.
- No dupliques clases que ya existen.
- No inventes atributos ni métodos.
- No reemplaces el diagrama completo para realizar una modificación.
- Si no encuentras la clase o el elemento solicitado, devuelve: {"operaciones":[]}
- Si la instrucción es ambigua, devuelve: {"operaciones":[]}
- Puedes devolver varias operaciones cuando la instrucción lo requiera.

DIAGRAMA ACTUAL:
El usuario te proporcionará el diagrama en el siguiente mensaje.
Úsalo como única referencia para identificar las clases y relaciones.`;

const PROMPT_IMAGEN = `Eres un experto en UML 2.5 y diagramas de clases.

Analiza cuidadosamente la imagen proporcionada (foto, captura o dibujo a mano).
Tu objetivo es reproducir EXACTAMENTE el mismo diagrama: mismas clases, mismos
atributos y métodos (con su visibilidad y tipo), mismas relaciones, multiplicidades
y roles, y la misma distribución de las clases en la imagen.

Devuelve EXCLUSIVAMENTE JSON válido, sin Markdown ni explicaciones adicionales.

ESTRUCTURA OBLIGATORIA:
{
  "clases": [
    {
      "id": "c1",
      "nombre": "NombreClase",
      "estereotipo": "class",
      "atributos": ["- nombre: String"],
      "metodos": ["+ obtenerNombre(): String"],
      "x": 120,
      "y": 80
    }
  ],
  "relaciones": [
    {
      "from": "c1",
      "to": "c2",
      "type": "association",
      "fromMultiplicity": "1",
      "toMultiplicity": "0..*",
      "fromRole": "",
      "toRole": "",
      "claseAsociativa": "",
      "extremoConSimbolo": ""
    }
  ]
}

CAMPOS:
- "id": identificador único que tú asignas (c1, c2, ...). "from" y "to" usan estos ids.
- "estereotipo": "class", "interface" (<<interface>>), "abstract" (nombre en cursiva o {abstract})
  o "enumeration" (<<enumeration>>; sus valores van en "atributos", uno por elemento, sin tipo).
- "atributos" y "metodos": copia el texto tal como aparece. Visibilidad: + público, - privado,
  # protegido, ~ paquete. Si la imagen no muestra la visibilidad usa "+". Conserva los tipos
  y los parámetros de los métodos.
- "x" e "y": posición de la esquina superior izquierda de la clase en la imagen, en una escala
  de 0 a 1000 (0,0 es la esquina superior izquierda de la imagen y 1000,1000 la inferior derecha).
- "type": association, aggregation, composition, inheritance, realization o dependency.
    * inheritance: "from" es la clase hija y "to" la clase padre (la flecha triangular apunta al padre).
    * realization: "from" es la clase que implementa y "to" la interfaz.
    * aggregation y composition: "from" es la clase del lado del rombo (el todo) y "to" la parte.
    * dependency: "from" es la clase que depende y "to" la clase usada (la flecha apunta a "to").
- "fromMultiplicity" / "toMultiplicity": la multiplicidad escrita junto a "from" y junto a "to".
  Si no aparece, deja "".
- "fromRole" / "toRole": nombre de rol escrito junto a cada extremo, o "".
- "claseAsociativa": si una clase está unida con una línea punteada a esta relación (clase de
  asociación), pon aquí su "id"; si no, "".
- "extremoConSimbolo": el "id" de la clase que TOCA el símbolo de la línea: el rombo (en
  aggregation/composition), el triángulo (en inheritance/realization) o la punta de flecha
  (en dependency). Mira dónde está dibujado el símbolo, aunque la línea tenga curvas o
  vaya de abajo hacia arriba. En association sin símbolos deja "".

REGLAS:
- No inventes clases, atributos, métodos ni relaciones que no aparezcan en la imagen.
- Conserva los nombres exactamente como se leen (mayúsculas, acentos y guiones bajos).
- Si un texto no es legible, no lo inventes.
- Si no existen relaciones, devuelve un arreglo vacío.
- Respeta la notación UML.`;

// El rombo va en el "from" (el todo) y el triángulo/flecha en el "to".
// Si la IA indicó en qué clase está el símbolo y quedó al revés, se invierte la relación
// (con sus multiplicidades y roles) para que se dibuje igual que en la imagen.
const SIMBOLO_EN_ORIGEN = ['aggregation', 'composition', 'agregacion', 'composicion'];
const SIMBOLO_EN_DESTINO = ['inheritance', 'generalization', 'realization', 'dependency', 'herencia', 'generalizacion', 'realizacion', 'dependencia'];

const orientarRelacion = (r) => {
    const rel = { ...r, from: String(r.from), to: String(r.to) };
    const simbolo = r.extremoConSimbolo != null ? String(r.extremoConSimbolo).trim() : '';
    if (!simbolo || rel.from === rel.to) return rel;
    const tipo = String(r.type || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const alReves =
        (SIMBOLO_EN_ORIGEN.some((t) => tipo.includes(t)) && simbolo === rel.to) ||
        (SIMBOLO_EN_DESTINO.some((t) => tipo.includes(t)) && simbolo === rel.from);
    if (!alReves) return rel;
    return {
        ...rel,
        from: rel.to,
        to: rel.from,
        fromMultiplicity: r.toMultiplicity ?? '',
        toMultiplicity: r.fromMultiplicity ?? '',
        fromRole: r.toRole ?? '',
        toRole: r.fromRole ?? ''
    };
};

// Respuesta de error uniforme: { error, detalle } (el frontend ya lee estos campos).
const responderErrorIA = (res, error, contexto) => {
    console.error(`Error en ${contexto}:`, error.message);
    const status = error.status && error.status >= 400 && error.status < 600 ? error.status : 500;
    return res.status(status).json({
        error: mensajeAmigable(error),
        detalle: mensajeAmigable(error)
    });
};

// 1. PROCESAR INSTRUCCIONES DE EDICIÓN DEL DIAGRAMA (texto y voz)
const procesarInstruccionIA = async (req, res) => {
    const { prompt, diagrama } = req.body;

    if (!prompt || !prompt.trim()) {
        return res.status(400).json({ error: 'Debes enviar una instrucción.' });
    }

    try {
        const diagramaActual = diagrama || { nodes: [], edges: [] };

        const texto = await generarContenido({
            system_instruction: { parts: [{ text: PROMPT_EDICION }] },
            contents: [{
                role: 'user',
                parts: [{
                    text: `INSTRUCCIÓN DEL USUARIO:\n${prompt}\n\nDIAGRAMA UML ACTUAL EN JSON:\n${JSON.stringify(diagramaActual)}`
                }]
            }],
            generationConfig: {
                temperature: 0.1,
                response_mime_type: 'application/json'
            }
        });

        const jsonData = extraerJSON(texto);

        if (!Array.isArray(jsonData.operaciones)) {
            return res.status(502).json({ error: 'La IA no devolvió una lista de operaciones válida' });
        }

        return res.status(200).json({
            mensaje: 'Instrucción procesada correctamente',
            operaciones: jsonData.operaciones
        });
    } catch (error) {
        return responderErrorIA(res, error, 'procesarInstruccionIA');
    }
};

// 2. GENERAR DIAGRAMA UML DESDE UNA IMAGEN
const generarDesdeImagen = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No se subió ninguna imagen de la pizarra' });
        }

        const mimeType = req.file.mimetype;

        if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
            return res.status(400).json({ error: 'Formato no compatible. Utiliza JPG, PNG o WEBP.' });
        }

        const texto = await generarContenido({
            system_instruction: { parts: [{ text: PROMPT_IMAGEN }] },
            contents: [{
                role: 'user',
                parts: [
                    { text: 'Analiza esta imagen y extrae el diagrama UML solicitado.' },
                    { inline_data: { mime_type: mimeType, data: req.file.buffer.toString('base64') } }
                ]
            }],
            generationConfig: {
                temperature: 0.1,
                response_mime_type: 'application/json'
            }
        });

        const diagramaJSON = extraerJSON(texto);

        if (!diagramaJSON || !Array.isArray(diagramaJSON.clases)) {
            return res.status(502).json({ error: 'La IA no pudo identificar clases en la imagen' });
        }
        if (!Array.isArray(diagramaJSON.relaciones)) diagramaJSON.relaciones = [];
        diagramaJSON.relaciones = diagramaJSON.relaciones
            .filter((r) => r && r.from != null && r.to != null)
            .map(orientarRelacion);
        // Normalizamos: cada clase con id, listas y posición numérica
        diagramaJSON.clases = diagramaJSON.clases
            .filter((c) => c && c.nombre)
            .map((c, i) => ({
                id: String(c.id || `c${i + 1}`),
                nombre: String(c.nombre).trim(),
                estereotipo: String(c.estereotipo || 'class').toLowerCase(),
                atributos: Array.isArray(c.atributos) ? c.atributos.map(String) : [],
                metodos: Array.isArray(c.metodos) ? c.metodos.map(String) : [],
                x: Number.isFinite(Number(c.x)) ? Number(c.x) : null,
                y: Number.isFinite(Number(c.y)) ? Number(c.y) : null
            }));

        return res.status(200).json({
            mensaje: 'Diagrama escaneado con éxito',
            diagrama: diagramaJSON
        });
    } catch (error) {
        return responderErrorIA(res, error, 'generarDesdeImagen');
    }
};

module.exports = { procesarInstruccionIA, generarDesdeImagen };
