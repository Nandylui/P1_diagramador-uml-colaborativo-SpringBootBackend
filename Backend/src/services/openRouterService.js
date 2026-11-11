
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

const generarRespuesta = async (messages) => {
    const apiKey = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL || 'openrouter/free';

    if (!apiKey) {
        throw new Error('OPENROUTER_API_KEY no está configurada');
    }

    try {
        const response = await fetch(OPENROUTER_URL, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'X-OpenRouter-Title': 'Diagramador UML'
            },
            body: JSON.stringify({
                model,
                messages,
                temperature: 0.7,
                max_tokens: 2500
            })
        });

        const data = await response.json();

        // Comprobar errores del proveedor
        if (!response.ok || data.error) {
            console.error('Respuesta de error de OpenRouter:', data);

            throw new Error(
                data.error?.message ||
                `Error HTTP de OpenRouter: ${response.status}`
            );
        }

        // Obtener contenido de la respuesta
        const contenido = data.choices?.[0]?.message?.content;

        // Algunas respuestas pueden contener bloques de texto
        if (typeof contenido === 'string' && contenido.trim()) {
            return contenido;
        }

        if (Array.isArray(contenido)) {
            const texto = contenido
                .filter(bloque => bloque.type === 'text')
                .map(bloque => bloque.text)
                .join('\n');

            if (texto.trim()) {
                return texto;
            }
        }

        // Mostrar información para diagnosticar
        console.error(
            'OpenRouter devolvió una respuesta sin contenido:',
            JSON.stringify({
                model: data.model,
                id: data.id,
                choices: data.choices,
                error: data.error
            }, null, 2)
        );

        throw new Error(
            `OpenRouter no devolvió contenido. HTTP: ${response.status}`
        );

    } catch (error) {
        console.error('Error en generarRespuesta:', error);
        throw error;
    }
};

module.exports = { generarRespuesta };
