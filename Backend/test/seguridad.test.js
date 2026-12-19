// Pruebas de validación del registro y del límite de intentos
const test = require('node:test');
const assert = require('node:assert/strict');
const { validarRegistro } = require('../src/controllers/authController');
const { limitarIntentos } = require('../src/middlewares/seguridad');

test('el registro exige datos válidos', () => {
    const ok = { username: 'luis', email: 'luis@correo.com', password: 'secreta1' };
    assert.equal(validarRegistro(ok), null);
    assert.match(validarRegistro({ ...ok, username: '' }), /obligatorios/);
    assert.match(validarRegistro({ ...ok, username: 'ab' }), /entre 3 y 50/);
    assert.match(validarRegistro({ ...ok, email: 'no-es-correo' }), /correo/);
    assert.match(validarRegistro({ ...ok, password: '123' }), /al menos 6/);
    assert.match(validarRegistro({ ...ok, password: 'x'.repeat(80) }), /demasiado larga/);
});

const respuestaFalsa = () => {
    const res = { codigo: 200, cuerpo: null, cabeceras: {} };
    res.status = (c) => ((res.codigo = c), res);
    res.json = (b) => ((res.cuerpo = b), res);
    res.setHeader = (k, v) => (res.cabeceras[k] = v);
    return res;
};

test('bloquea después del máximo de intentos por IP', () => {
    const limite = limitarIntentos({ ventanaMs: 60000, maximo: 3 });
    let pasaron = 0;
    for (let i = 0; i < 5; i++) {
        const res = respuestaFalsa();
        limite({ ip: '1.2.3.4' }, res, () => pasaron++);
        if (i >= 3) assert.equal(res.codigo, 429);
    }
    assert.equal(pasaron, 3);
    // otra IP no se ve afectada
    let otra = false;
    limite({ ip: '5.6.7.8' }, respuestaFalsa(), () => (otra = true));
    assert.ok(otra);
});
