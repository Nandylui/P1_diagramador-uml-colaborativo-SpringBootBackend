// src/generators/flutterGenerator.js
// Genera una app móvil Flutter que consume el backend Spring Boot generado
// (registro, inicio de sesión y CRUD de cada clase del diagrama).

const fs = require('fs-extra');
const path = require('path');

const TEMPLATES = path.join(__dirname, '..', 'templates', 'flutter');

const textoDart = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\$/g, '\\$')}'`;

const tipoFlutter = (javaType, esEnum) => {
    if (esEnum) return 'opciones';
    switch (javaType) {
        case 'Integer':
        case 'Long':
            return 'entero';
        case 'Double':
        case 'Float':
        case 'BigDecimal':
            return 'decimal';
        case 'Boolean':
            return 'booleano';
        case 'LocalDate':
            return 'fecha';
        case 'LocalDateTime':
            return 'fechaHora';
        case 'LocalTime':
            return 'hora';
        default:
            return 'texto';
    }
};

const etiqueta = (texto) => {
    const t = String(texto || '')
        .replace(/_/g, ' ')
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .trim();
    return t.charAt(0).toUpperCase() + t.slice(1);
};

// Campos de una entidad incluyendo los heredados (primero los del padre)
const camposDe = (clase, modelo) => {
    const cadena = [];
    let c = clase;
    while (c) {
        cadena.unshift(c);
        c = c.padreId ? modelo.porId[c.padreId] : null;
    }
    const lista = [];
    cadena.forEach((x) => {
        x.campos.forEach((campo) => {
            const tipo = tipoFlutter(campo.java, campo.esEnum);
            let extra = '';
            if (tipo === 'opciones') {
                const en = modelo.enums.find((e) => e.javaName === campo.java);
                const literales = en ? en.literales : [];
                extra = `, opciones: [${literales.map(textoDart).join(', ')}]`;
            }
            lista.push(`Campo(${textoDart(campo.campo)}, ${textoDart(etiqueta(campo.original || campo.campo))}, TipoCampo.${tipo}${extra})`);
        });
        x.relaciones.forEach((rel) => {
            const destino = modelo.porId[rel.destinoId];
            // Una relación hacia una clase abstracta no tiene CRUD propio: se omite en el formulario
            if (!destino || destino.estereotipo === 'abstract') return;
            lista.push(
                `Campo(${textoDart(rel.campo)}, ${textoDart(etiqueta(rel.campo))}, TipoCampo.relacion, rutaRelacion: ${textoDart(`${destino.path}s`)}${rel.obligatoria ? ', obligatorio: true' : ''})`
            );
        });
    });
    return lista;
};

const generarEntidadesDart = (modelo) => {
    const bloques = modelo.entidades
        .filter((e) => e.estereotipo !== 'abstract')
        .map((e) => {
            const campos = camposDe(e, modelo);
            return `  Entidad(
    nombre: ${textoDart(e.javaName)},
    ruta: ${textoDart(`${e.path}s`)},
    campos: [
${campos.map((c) => `      ${c},`).join('\n')}
    ],
  ),`;
        });
    return `// Archivo generado desde el diagrama UML: una entrada por cada clase.
import 'modelo_base.dart';

const List<Entidad> entidades = [
${bloques.join('\n')}
];
`;
};

const generarConfigDart = (nombreApp) => `// Configuración de la app.
class Config {
  // Emulador de Android: 10.0.2.2 apunta al localhost de tu PC.
  // Celular físico: pon la IP de tu PC en la red WiFi, por ejemplo http://192.168.0.10:8081
  // Navegador (flutter run -d chrome): http://localhost:8081
  static const String baseUrl = 'http://10.0.2.2:8081';

  static const String nombreApp = ${textoDart(nombreApp)};

  static const Duration timeout = Duration(seconds: 15);
}
`;

const generarPubspec = (paquete, nombreApp) => `name: ${paquete}
description: App móvil generada desde el diagrama UML (${nombreApp}).
publish_to: 'none'
version: 1.0.0+1

environment:
  sdk: '>=3.0.0 <4.0.0'

dependencies:
  flutter:
    sdk: flutter
  http: ^1.2.0
  shared_preferences: ^2.2.0

dev_dependencies:
  flutter_test:
    sdk: flutter

flutter:
  uses-material-design: true
`;

const generarTest = (paquete) => `// Prueba básica: la app arranca en la pantalla de inicio de sesión.
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:${paquete}/entidades.dart';
import 'package:${paquete}/main.dart';
import 'package:${paquete}/modelo_base.dart';

void main() {
  testWidgets('Muestra el inicio de sesión cuando no hay sesión', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const App());
    await tester.pumpAndSettle();
    expect(find.text('Ingresar'), findsOneWidget);
  });

  test('Hay una entidad por cada clase del diagrama', () {
    expect(entidades, isNotEmpty);
    expect(resumenRegistro({'id': 1, 'nombre': 'Ana'}), '#1 - Ana');
  });
}
`;

const ANALYSIS_OPTIONS = `# Opciones del analizador de Dart (sin dependencias externas)
analyzer:
  exclude:
    - build/**
`;

const generarManifest = (nombreApp) => `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- Permisos para consumir el backend por HTTP -->
    <uses-permission android:name="android.permission.INTERNET"/>
    <application
        android:label="${nombreApp.replace(/[<>&"]/g, '')}"
        android:name="\${applicationName}"
        android:icon="@mipmap/ic_launcher"
        android:usesCleartextTraffic="true">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTop"
            android:taskAffinity=""
            android:theme="@style/LaunchTheme"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|smallestScreenSize|locale|layoutDirection|fontScale|screenLayout|density|uiMode"
            android:hardwareAccelerated="true"
            android:windowSoftInputMode="adjustResize">
            <meta-data
              android:name="io.flutter.embedding.android.NormalTheme"
              android:resource="@style/NormalTheme"
              />
            <intent-filter>
                <action android:name="android.intent.action.MAIN"/>
                <category android:name="android.intent.category.LAUNCHER"/>
            </intent-filter>
        </activity>
        <meta-data
            android:name="flutterEmbedding"
            android:value="2" />
    </application>
    <queries>
        <intent>
            <action android:name="android.intent.action.PROCESS_TEXT"/>
            <data android:mimeType="text/plain"/>
        </intent>
    </queries>
</manifest>
`;

const generarReadme = (paquete, modelo) => `# ${paquete}

App móvil Flutter generada desde el diagrama UML. Consume el backend Spring Boot
generado con el botón "Exportar S_B" (por defecto en el puerto 8081).

## Cómo ejecutarla

1. Levanta primero el backend Spring Boot (\`mvn spring-boot:run\`).
2. Dentro de esta carpeta ejecuta:

   \`\`\`
   flutter create --platforms=android,ios,web .
   flutter pub get
   flutter run
   \`\`\`

   \`flutter create .\` solo agrega las carpetas de cada plataforma; no reemplaza
   los archivos que ya vienen (lib/, pubspec.yaml ni el AndroidManifest con permiso de Internet).
3. Ajusta la URL del backend en \`lib/config.dart\`:
   - Emulador Android: \`http://10.0.2.2:8081\` (valor por defecto)
   - Celular físico: \`http://IP-DE-TU-PC:8081\` (misma red WiFi)
   - Navegador: \`http://localhost:8081\`

## Qué incluye

- Registro de usuario e inicio de sesión (\`/api/auth/registro\` y \`/api/auth/login\`), con la sesión guardada en el teléfono.
- Una pantalla por cada clase del diagrama con lista, creación, edición y borrado.
- Las relaciones se eligen con una lista desplegable de los registros existentes.

Clases: ${modelo.entidades.filter((e) => e.estereotipo !== 'abstract').map((e) => e.javaName).join(', ')}
`;

const nombrePaquete = (texto) => {
    let s = String(texto || 'app')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    if (!s || /^[0-9]/.test(s)) s = `app_${s}`;
    return `${s}_app`;
};

// Copia la carpeta de plantillas fijas (lib/, screens/)
const copiarFijos = async (destino) => {
    await fs.copy(path.join(TEMPLATES, 'lib'), path.join(destino, 'lib'));
};

const generarFlutter = async (modelo, projectName, raiz) => {
    const paquete = nombrePaquete(projectName);
    const nombreApp = `Gestión ${projectName}`;
    const carpeta = path.join(raiz, paquete);

    await copiarFijos(carpeta);
    await fs.writeFile(path.join(carpeta, 'lib', 'entidades.dart'), generarEntidadesDart(modelo), 'utf8');
    await fs.writeFile(path.join(carpeta, 'lib', 'config.dart'), generarConfigDart(nombreApp), 'utf8');
    await fs.writeFile(path.join(carpeta, 'pubspec.yaml'), generarPubspec(paquete, nombreApp), 'utf8');
    await fs.writeFile(path.join(carpeta, 'README.md'), generarReadme(paquete, modelo), 'utf8');
    await fs.ensureDir(path.join(carpeta, 'test'));
    await fs.writeFile(path.join(carpeta, 'test', 'widget_test.dart'), generarTest(paquete), 'utf8');
    await fs.writeFile(path.join(carpeta, 'analysis_options.yaml'), ANALYSIS_OPTIONS, 'utf8');
    const manifest = path.join(carpeta, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
    await fs.ensureDir(path.dirname(manifest));
    await fs.writeFile(manifest, generarManifest(nombreApp), 'utf8');

    return { carpeta: paquete };
};

module.exports = { generarFlutter };
