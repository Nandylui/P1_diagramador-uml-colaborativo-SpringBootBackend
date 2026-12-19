// Cliente HTTP para el backend Spring Boot generado.
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'config.dart';

class ApiException implements Exception {
  final String mensaje;
  final int? status;
  ApiException(this.mensaje, {this.status});

  bool get noAutorizado => status == 401;

  @override
  String toString() => mensaje;
}

class Api {
  static String? token;
  static Map<String, dynamic>? usuario;

  static const _claveToken = 'token';
  static const _claveUsuario = 'usuario';

  static Uri _uri(String ruta) => Uri.parse('${Config.baseUrl}$ruta');

  static Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  // ---------- Sesión ----------
  static Future<bool> cargarSesion() async {
    final prefs = await SharedPreferences.getInstance();
    token = prefs.getString(_claveToken);
    final u = prefs.getString(_claveUsuario);
    usuario = u == null ? null : jsonDecode(u) as Map<String, dynamic>;
    return token != null;
  }

  static Future<void> _guardarSesion(Map<String, dynamic> respuesta) async {
    token = respuesta['token'] as String?;
    usuario = respuesta['usuario'] as Map<String, dynamic>?;
    final prefs = await SharedPreferences.getInstance();
    if (token != null) await prefs.setString(_claveToken, token!);
    if (usuario != null) await prefs.setString(_claveUsuario, jsonEncode(usuario));
  }

  static Future<void> cerrarSesion() async {
    try {
      await http.post(_uri('/api/auth/logout'), headers: _headers).timeout(Config.timeout);
    } catch (_) {
      // Si el servidor no responde igual cerramos la sesión local
    }
    token = null;
    usuario = null;
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_claveToken);
    await prefs.remove(_claveUsuario);
  }

  static Future<void> login(String email, String password) async {
    final r = await _enviar(() => http.post(
          _uri('/api/auth/login'),
          headers: _headers,
          body: jsonEncode({'email': email, 'password': password}),
        ));
    await _guardarSesion(r as Map<String, dynamic>);
  }

  static Future<void> registro(String nombre, String email, String password) async {
    final r = await _enviar(() => http.post(
          _uri('/api/auth/registro'),
          headers: _headers,
          body: jsonEncode({'nombre': nombre, 'email': email, 'password': password}),
        ));
    await _guardarSesion(r as Map<String, dynamic>);
  }

  // ---------- CRUD genérico ----------
  static Future<List<Map<String, dynamic>>> listar(String ruta) async {
    final r = await _enviar(() => http.get(_uri('/api/$ruta'), headers: _headers));
    return (r as List).cast<Map<String, dynamic>>();
  }

  static Future<Map<String, dynamic>> crear(String ruta, Map<String, dynamic> datos) async {
    final r = await _enviar(() => http.post(_uri('/api/$ruta'), headers: _headers, body: jsonEncode(datos)));
    return r as Map<String, dynamic>;
  }

  static Future<Map<String, dynamic>> actualizar(String ruta, dynamic id, Map<String, dynamic> datos) async {
    final r = await _enviar(() => http.put(_uri('/api/$ruta/$id'), headers: _headers, body: jsonEncode(datos)));
    return r as Map<String, dynamic>;
  }

  static Future<void> eliminar(String ruta, dynamic id) async {
    await _enviar(() => http.delete(_uri('/api/$ruta/$id'), headers: _headers));
  }

  // Ejecuta la petición y convierte los errores en mensajes legibles
  static Future<dynamic> _enviar(Future<http.Response> Function() peticion) async {
    http.Response respuesta;
    try {
      respuesta = await peticion().timeout(Config.timeout);
    } catch (e) {
      throw ApiException('No se pudo conectar con el servidor (${Config.baseUrl}). Revisa que el backend esté encendido.');
    }

    final cuerpo = utf8.decode(respuesta.bodyBytes);
    dynamic json;
    if (cuerpo.isNotEmpty) {
      try {
        json = jsonDecode(cuerpo);
      } catch (_) {
        json = null;
      }
    }

    if (respuesta.statusCode >= 200 && respuesta.statusCode < 300) {
      return json;
    }

    String mensaje = 'Error ${respuesta.statusCode}';
    if (json is Map && json['error'] != null) mensaje = json['error'].toString();
    if (respuesta.statusCode == 404) mensaje = 'Registro no encontrado';
    throw ApiException(mensaje, status: respuesta.statusCode);
  }
}
