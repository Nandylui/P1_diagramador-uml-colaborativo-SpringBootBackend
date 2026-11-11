// src/controllers/aiController.js
// Controlador para manejar las solicitudes relacionadas con la IA


// 1. PROCESAR INSTRUCCIONES DE EDICIÓN DEL DIAGRAMA
const procesarInstruccionIA = async (req, res) => {
    const { prompt, diagrama } = req.body;

    if (!prompt || !prompt.trim()) {
        return res.status(400).json({
            error: "Debes enviar una instrucción."
        });
    }

    try {
        const diagramaActual = diagrama || {
            nodes: [],
            edges: []
        };

        const response = await fetch(
            "https://openrouter.ai/api/v1/chat/completions",
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model: process.env.OPENROUTER_MODEL || "openrouter/free",
                    messages: [
                        {
                            role: "system",
                            content: `
Eres un experto en UML 2.5 y en edición de diagramas de clases.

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
{
  "accion": "crear_clase",
  "nombre": "NombreClase",
  "atributos": [],
  "metodos": []
}

2. eliminar_clase:
{
  "accion": "eliminar_clase",
  "nodoId": "ID_REAL_DEL_NODO"
}

3. agregar_atributo:
{
  "accion": "agregar_atributo",
  "nodoId": "ID_REAL_DEL_NODO",
  "atributo": "+ nombre: String"
}

4. eliminar_atributo:
{
  "accion": "eliminar_atributo",
  "nodoId": "ID_REAL_DEL_NODO",
  "atributo": "+ nombre: String"
}

5. editar_atributo:
{
  "accion": "editar_atributo",
  "nodoId": "ID_REAL_DEL_NODO",
  "anterior": "+ nombre: String",
  "nuevo": "+ nombres: String"
}

6. agregar_metodo:
{
  "accion": "agregar_metodo",
  "nodoId": "ID_REAL_DEL_NODO",
  "metodo": "+ saludar(): void"
}

7. eliminar_metodo:
{
  "accion": "eliminar_metodo",
  "nodoId": "ID_REAL_DEL_NODO",
  "metodo": "+ getNombre(): String"
}

8. editar_metodo:
{
  "accion": "editar_metodo",
  "nodoId": "ID_REAL_DEL_NODO",
  "anterior": "+ getNombre(): String",
  "nuevo": "+ obtenerNombre(): String"
}

9. crear_relacion:
{
  "accion": "crear_relacion",
  "sourceId": "ID_REAL_CLASE_ORIGEN",
  "targetId": "ID_REAL_CLASE_DESTINO",
  "tipo": "association",
  "fromMultiplicity": "1",
  "toMultiplicity": "0..*"
}

10. eliminar_relacion:
{
  "accion": "eliminar_relacion",
  "edgeId": "ID_REAL_DE_LA_RELACION"
}

REGLAS IMPORTANTES:

- Analiza siempre el diagrama UML actual antes de responder.
- Los nodos y relaciones existentes están identificados por sus IDs.
- Para modificar o eliminar elementos, utiliza los IDs reales proporcionados.
- NUNCA inventes un nodoId ni un edgeId.
- Si el usuario pide eliminar un método, utiliza eliminar_metodo.
- Si pide eliminar un atributo, utiliza eliminar_atributo.
- Si pide crear una clase, utiliza crear_clase.
- Crear una clase llamada "Padre" NO significa crear automáticamente
  una clase "Hijo".
- No crees clases ni relaciones que el usuario no haya solicitado.
- No dupliques clases que ya existen.
- No inventes atributos ni métodos.
- No reemplaces el diagrama completo para realizar una modificación.
- Si no encuentras la clase o el elemento solicitado, devuelve:
  {"operaciones":[]}
- Si la instrucción es ambigua, devuelve:
  {"operaciones":[]}
- Puedes devolver varias operaciones cuando la instrucción lo requiera.

DIAGRAMA ACTUAL:
El usuario te proporcionará el diagrama en el siguiente mensaje.
Úsalo como única referencia para identificar las clases y relaciones.
`
                        },
                        {
                            role: "user",
                            content: `
INSTRUCCIÓN DEL USUARIO:
${prompt}

DIAGRAMA UML ACTUAL EN JSON:
${JSON.stringify(diagramaActual)}
`
                        }
                    ],
                    temperature: 0.1,
                    max_tokens: 2500
                })
            }
        );

        if (!response.ok) {
            const errorText = await response.text();

            console.error("Error de OpenRouter:", errorText);

            return res.status(response.status).json({
                error: "Error de comunicación con la IA",
                detalle: errorText
            });
        }

        const data = await response.json();

        let content = data.choices?.[0]?.message?.content;

        if (Array.isArray(content)) {
            content = content
                .map(item => item.text || "")
                .join("");
        }

        if (!content || typeof content !== "string") {
            return res.status(500).json({
                error: "La IA no devolvió contenido válido"
            });
        }

        content = content
            .replace(/```json/gi, "")
            .replace(/```/g, "")
            .trim();

        let jsonData;

        try {
            jsonData = JSON.parse(content);
        } catch {
            const jsonMatch = content.match(/\{[\s\S]*\}/);

            if (!jsonMatch) {
                throw new Error("La respuesta de IA no contiene JSON válido");
            }

            jsonData = JSON.parse(jsonMatch[0]);
        }

        if (!Array.isArray(jsonData.operaciones)) {
            return res.status(500).json({
                error: "La IA no devolvió una lista de operaciones válida"
            });
        }

        console.log("Operaciones propuestas por IA:", jsonData.operaciones);

        return res.status(200).json({
            mensaje: "Instrucción procesada correctamente",
            operaciones: jsonData.operaciones
        });

    } catch (error) {
        console.error("Error en el controlador de IA:", error);

        return res.status(500).json({
            error: "Error interno del servidor al procesar la instrucción"
        });
    }
};


// Generar diagrama desde una imagen de pizarra --> FALTA DESARROLLAR....

// GENERAR DIAGRAMA UML DESDE UNA IMAGEN
const generarDesdeImagen = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                error: "No se subió ninguna imagen de la pizarra"
            });
        }

        const base64Image = req.file.buffer.toString("base64");
        const mimeType = req.file.mimetype;

        // Validar formato de imagen
        if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
            return res.status(400).json({
                error: "Formato de imagen no compatible. Utiliza JPG, PNG o WEBP."
            });
        }

        const imageUrl = `data:${mimeType};base64,${base64Image}`;

        const response = await fetch(
            "https://openrouter.ai/api/v1/chat/completions",
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    model: process.env.OPENROUTER_VISION_MODEL ||
                        "meta-llama/llama-3.2-11b-vision-instruct:free",

                    messages: [
                        {
                            role: "system",
                            content: `
Eres un experto en UML 2.5 y diagramas de clases.

Analiza cuidadosamente la imagen proporcionada.
Identifica las clases, atributos, métodos y relaciones
que sean visibles en la imagen.

Devuelve EXCLUSIVAMENTE JSON válido, sin Markdown
ni explicaciones adicionales.

ESTRUCTURA OBLIGATORIA:

{
  "clases": [
    {
      "nombre": "NombreClase",
      "atributos": ["+ nombre: String"],
      "metodos": ["+ obtenerNombre(): String"]
    }
  ],
  "relaciones": [
    {
      "from": "ClaseOrigen",
      "to": "ClaseDestino",
      "type": "association",
      "fromMultiplicity": "1",
      "toMultiplicity": "0..*"
    }
  ]
}

REGLAS:
- No inventes clases que no aparezcan en la imagen.
- No inventes atributos ni métodos.
- Conserva los nombres que se puedan leer.
- Si un elemento no es legible, no lo inventes.
- Identifica las relaciones únicamente cuando sean visibles.
- Si no existen relaciones, devuelve un arreglo vacío.
- Si no puedes identificar una clase, no la inventes.
- Respeta la notación UML.
`
                        },
                        {
                            role: "user",
                            content: [
                                {
                                    type: "text",
                                    text: "Analiza esta imagen y extrae el diagrama UML solicitado."
                                },
                                {
                                    type: "image_url",
                                    image_url: {
                                        url: imageUrl
                                    }
                                }
                            ]
                        }
                    ],
                    temperature: 0.1,
                    max_tokens: 2500
                })
            }
        );

        // Leer respuesta de OpenRouter
        const data = await response.json();

        console.log("Estado HTTP OpenRouter Vision:", response.status);

        // Comprobar errores de OpenRouter
        if (!response.ok) {
            console.error(
                "Error de OpenRouter Vision:",
                JSON.stringify(data, null, 2)
            );

            return res.status(response.status).json({
                error: "OpenRouter no pudo procesar la imagen",
                detalle: data.error?.message || "Error desconocido"
            });
        }

        // Obtener contenido generado
        let contenidoIA = data.choices?.[0]?.message?.content;

        // Algunos modelos devuelven contenido en formato de arreglo
        if (Array.isArray(contenidoIA)) {
            contenidoIA = contenidoIA
                .map(item => item.text || "")
                .join("");
        }

        if (!contenidoIA || typeof contenidoIA !== "string") {
            console.error(
                "Respuesta inesperada de OpenRouter:",
                JSON.stringify(data, null, 2)
            );

            throw new Error("OpenRouter no devolvió contenido válido");
        }

        // Limpiar Markdown
        contenidoIA = contenidoIA
            .replace(/```json/gi, "")
            .replace(/```/g, "")
            .trim();

        // Extraer JSON
        let diagramaJSON;

        try {
            diagramaJSON = JSON.parse(contenidoIA);
        } catch {
            const jsonMatch = contenidoIA.match(/\{[\s\S]*\}/);

            if (!jsonMatch) {
                throw new Error("La respuesta no contiene JSON válido");
            }

            diagramaJSON = JSON.parse(jsonMatch[0]);
        }

        // Validar estructura del diagrama
        if (
            !diagramaJSON ||
            !Array.isArray(diagramaJSON.clases) ||
            !Array.isArray(diagramaJSON.relaciones)
        ) {
            throw new Error("La estructura del diagrama es incorrecta");
        }

        console.log(
            "Diagrama extraído correctamente:",
            JSON.stringify(diagramaJSON, null, 2)
        );

        return res.status(200).json({
            mensaje: "Diagrama escaneado con éxito",
            diagrama: diagramaJSON
        });

    } catch (error) {
        console.error("Error en la IA de Visión:", error);

        return res.status(500).json({
            error: "No se pudo procesar la imagen",
            detalle: error.message
        });
    }
};

// Exportamos exactamente las dos funciones que existen en este archivo
module.exports = { procesarInstruccionIA, generarDesdeImagen };
