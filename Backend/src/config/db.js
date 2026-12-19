// src/config/db.js
// Conexión a PostgreSQL con el paquete 'pg'.
//  - Local: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD (archivo .env)
//  - Railway / nube: DATABASE_URL (la crea Railway) y DB_SSL=true si la BD lo pide

const { Pool } = require('pg');
require('dotenv').config();

const usarSSL = String(process.env.DB_SSL || '').toLowerCase() === 'true';

const configuracion = process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
          user: process.env.DB_USER,
          host: process.env.DB_HOST,
          password: process.env.DB_PASSWORD,
          database: process.env.DB_NAME,
          port: process.env.DB_PORT,
      };

if (usarSSL) configuracion.ssl = { rejectUnauthorized: false };

const pool = new Pool(configuracion);

// Un cliente inactivo que pierde la conexión no debe tumbar todo el servidor:
// el pool lo descarta y abre otro en la siguiente consulta.
pool.on('error', (err) => {
    console.error('Error inesperado en una conexión de PostgreSQL:', err.message);
});

module.exports = pool;
