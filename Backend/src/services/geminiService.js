// src/services/geminiService.js
// Cliente resiliente para la API de Google Gemini.
//
// Problema que resuelve: cuando Google responde 503 ("model is overloaded"),
// 429 (cuota/límite de peticiones) o la red se cuelga, el usuario veía un error
// y no se generaba nada. Aquí:
//   - cada petición tiene timeout (antes podía quedarse colgada indefinidamente)
//   - los errores transitorios (429/500/502/503/504/timeout) se reintentan con backoff
//   - si un modelo sigue saturado se prueba el siguiente de la lista (GEMINI_MODELS)
//   - la API key viaja en cabecera, no en la URL (no queda en logs)

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

// Orden de preferencia. Se puede sobreescribir en .env: GEMINI_MODELS=modelo1,modelo2
// Los modelos "lite" van primero: los "flash" completos suelen devolver 503 por alta demanda
// y los 2.x ya fueron retirados. Si un modelo desaparece (404) se salta al siguiente.
const MODELOS_POR_DEFECTO = [
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3.8-flash',
    'gemini-flash-latest'
];

const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 25000;
const REINTENTOS_POR_MODELO = Number(process.env.GEMINI_RETRIES) || 1;

const ESTADOS_TRANSITORIOS = new Set([429, 500, 502, 503, 504]);

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const obtenerModelos = () => {
    const configurados = (process.env.GEMINI_MODELS || '')
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean);
    return configurados.length ? configurados : MODELOS_POR_DEFECTO;
};

// Error con información útil para devolver al frontend.
class GeminiError extends Error {
    constructor(mensaje, { status = 502, transitorio = false } = {}) {
        super(mensaje);
        this.name = 'GeminiError';
        this.status = status;
        this.transitorio = transitorio;
    }
}

// Mensaje entendible para el usuario final.
const mensajeAmigable = (error) => {
    if (!(error instanceof GeminiError)) return 'No se pudo contactar con la IA.';
    if (error.status === 401 || error.status === 403) {
        return 'La API key de Gemini es inválida o no tiene permisos. Revisa GEMINI_API_KEY en el .env del backend.';
    }
    if (error.status === 429) {
        return 'Se alcanzó el límite de uso de la IA (cuota). Espera un minuto e inténtalo de nuevo.';
    }
    if (error.transitorio) {
        return 'Los servidores de la IA están saturados en este momento. Inténtalo de nuevo en unos segundos.';
    }
    return error.message;
};

// Una sola llamada HTTP a un modelo concreto.
const llamarModelo = async (modelo, cuerpo) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new GeminiError('GEMINI_API_KEY no está configurada en el .env del backend', { status: 500 });
    }

    let response;
    try {
        response = await fetch(`${BASE_URL}/${modelo}:generateContent`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey
            },
            body: JSON.stringify(cuerpo),
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
    } catch (error) {
        // Timeout o fallo de red: se considera transitorio.
        const timeout = error.name === 'TimeoutError' || error.name === 'AbortError';
        throw new GeminiError(
            timeout ? `Gemini (${modelo}) no respondió en ${TIMEOUT_MS / 1000}s` : `Error de red con Gemini: ${error.cause?.code || error.message}`,
            { status: 503, transitorio: true }
        );
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        const detalle = data.error?.message || `HTTP ${response.status}`;
        throw new GeminiError(`Gemini (${modelo}): ${detalle}`, {
            status: response.status,
            transitorio: ESTADOS_TRANSITORIOS.has(response.status)
        });
    }

    const partes = data.candidates?.[0]?.content?.parts || [];
    const texto = partes.map((p) => p.text || '').join('').trim();

    if (!texto) {
        // Respuesta vacía (bloqueo de seguridad, MAX_TOKENS, etc.): se prueba otro modelo.
        const motivo = data.promptFeedback?.blockReason || data.candidates?.[0]?.finishReason || 'sin contenido';
        throw new GeminiError(`Gemini (${modelo}) devolvió una respuesta vacía (${motivo})`, {
            status: 502,
            transitorio: true
        });
    }

    return texto;
};

// Llama a Gemini con reintentos y respaldo entre modelos. Devuelve el texto generado.
const generarContenido = async (cuerpo) => {
    let ultimoError;

    for (const modelo of obtenerModelos()) {
        for (let intento = 0; intento <= REINTENTOS_POR_MODELO; intento++) {
            try {
                return await llamarModelo(modelo, cuerpo);
            } catch (error) {
                ultimoError = error;
                console.warn(`[Gemini] ${error.message} (modelo ${modelo}, intento ${intento + 1})`);

                // 404 = el modelo no existe para esta key: pasar directamente al siguiente.
                if (error.status === 404) break;
                // Errores definitivos (key inválida, petición mal formada...): no tiene sentido seguir.
                if (!error.transitorio) throw error;

                if (intento < REINTENTOS_POR_MODELO) {
                    // Backoff exponencial con algo de aleatoriedad: ~1s, ~2s...
                    await esperar(1000 * 2 ** intento + Math.random() * 400);
                }
            }
        }
    }

    throw ultimoError || new GeminiError('No se pudo obtener respuesta de la IA');
};

// Conversación de chat: recibe mensajes estilo OpenAI [{role: 'system'|'user'|'assistant', content}]
// y devuelve el texto de la respuesta.
const generarRespuestaChat = async (messages, { temperature = 0.7, maxTokens = 2500 } = {}) => {
    const sistema = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n');

    // Gemini usa 'user' / 'model', exige que la conversación empiece con 'user'
    // y funciona mejor con turnos alternados: se fusionan los consecutivos del mismo rol.
    const contents = [];
    for (const m of messages) {
        if (m.role === 'system' || !m.content) continue;
        const role = m.role === 'assistant' ? 'model' : 'user';
        const ultimo = contents[contents.length - 1];
        if (ultimo && ultimo.role === role) {
            ultimo.parts[0].text += `\n\n${m.content}`;
        } else if (contents.length > 0 || role === 'user') {
            contents.push({ role, parts: [{ text: m.content }] });
        }
    }

    if (contents.length === 0) {
        throw new GeminiError('No hay mensajes para enviar a la IA', { status: 400 });
    }

    const cuerpo = {
        contents,
        generationConfig: { temperature, maxOutputTokens: maxTokens }
    };
    if (sistema) cuerpo.system_instruction = { parts: [{ text: sistema }] };

    return generarContenido(cuerpo);
};

// Extrae un objeto JSON del texto aunque venga con ```json ... ``` o texto alrededor.
const extraerJSON = (texto) => {
    const limpio = texto.replace(/```json/gi, '').replace(/```/g, '').trim();
    try {
        return JSON.parse(limpio);
    } catch {
        const coincidencia = limpio.match(/\{[\s\S]*\}/);
        if (!coincidencia) throw new Error('La respuesta de la IA no contiene JSON válido');
        return JSON.parse(coincidencia[0]);
    }
};

module.exports = { generarContenido, generarRespuestaChat, extraerJSON, GeminiError, mensajeAmigable };
