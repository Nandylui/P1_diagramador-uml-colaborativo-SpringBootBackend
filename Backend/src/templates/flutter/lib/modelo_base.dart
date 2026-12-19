// Descripción genérica de las entidades del backend (la lista real está en entidades.dart).

enum TipoCampo { texto, entero, decimal, booleano, fecha, fechaHora, hora, opciones, relacion }

class Campo {
  final String nombre; // nombre del campo en el JSON
  final String etiqueta; // texto que ve el usuario
  final TipoCampo tipo;
  final List<String> opciones; // para enumeraciones
  final String? rutaRelacion; // para relaciones: ruta del CRUD relacionado
  final bool obligatorio;

  const Campo(
    this.nombre,
    this.etiqueta,
    this.tipo, {
    this.opciones = const [],
    this.rutaRelacion,
    this.obligatorio = false,
  });
}

class Entidad {
  final String nombre;
  final String ruta; // por ejemplo "clientes" -> /api/clientes
  final List<Campo> campos;

  const Entidad({required this.nombre, required this.ruta, required this.campos});
}

// Campos que mejor identifican un registro, en orden de preferencia
const _camposTitulo = ['nombre', 'name', 'nombres', 'titulo', 'title', 'razonsocial', 'apellido', 'codigo', 'email'];

bool _textoUtil(dynamic valor) => valor is String && valor.trim().isNotEmpty;

// Texto corto para mostrar un registro en listas y combos.
// Usa primero el nombre (o título, código...) y solo si no hay, el primer texto.
String resumenRegistro(Map<String, dynamic> registro) {
  final id = registro['id'];
  for (final preferido in _camposTitulo) {
    for (final entrada in registro.entries) {
      if (entrada.key.toLowerCase().replaceAll('_', '') == preferido && _textoUtil(entrada.value)) {
        return '#$id - ${entrada.value}';
      }
    }
  }
  for (final entrada in registro.entries) {
    final clave = entrada.key.toLowerCase();
    if ((clave.contains('nombre') || clave.contains('titulo')) && _textoUtil(entrada.value)) {
      return '#$id - ${entrada.value}';
    }
  }
  for (final entrada in registro.entries) {
    if (entrada.key == 'id') continue;
    final valor = entrada.value;
    if (valor is String && valor.trim().isNotEmpty) return '#$id - $valor';
  }
  for (final entrada in registro.entries) {
    if (entrada.key == 'id') continue;
    final valor = entrada.value;
    if (valor != null && valor is! Map && valor is! List) return '#$id - $valor';
  }
  return '#$id';
}

String valorComoTexto(dynamic valor) {
  if (valor == null) return '-';
  if (valor is bool) return valor ? 'Sí' : 'No';
  if (valor is Map) return resumenRegistro(valor.cast<String, dynamic>());
  return valor.toString();
}
