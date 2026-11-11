
require('dotenv').config();

const { generarRespuesta } = require('./services/openRouterService');

const probarIA = async () => {
    try {
        console.log('Conectando con OpenRouter...');

        const respuesta = await generarRespuesta([
            {
                role: 'system',
                content: 'Eres un asistente especializado en diseño de bases de datos y diagramas UML.'
            },
            {
                role: 'user',
                content: '¿Qué es una clase en un diagrama UML?'
            }
        ]);

        console.log('\nRespuesta de la IA:');
        console.log(respuesta);

        console.log('\n¡Prueba exitosa! OpenRouter funciona correctamente.');

    } catch (error) {
        console.error('\nLa prueba falló:', error.message);
    }
};

probarIA();
