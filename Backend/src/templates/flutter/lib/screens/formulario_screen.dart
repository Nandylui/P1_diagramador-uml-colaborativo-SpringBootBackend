import 'package:flutter/material.dart';

import '../api.dart';
import '../modelo_base.dart';

// Formulario genérico para crear o editar un registro de cualquier entidad
class FormularioScreen extends StatefulWidget {
  final Entidad entidad;
  final Map<String, dynamic>? registro; // null = nuevo

  const FormularioScreen({super.key, required this.entidad, this.registro});

  @override
  State<FormularioScreen> createState() => _FormularioScreenState();
}

class _FormularioScreenState extends State<FormularioScreen> {
  final _formKey = GlobalKey<FormState>();
  final Map<String, TextEditingController> _controladores = {};
  final Map<String, dynamic> _valores = {};
  final Map<String, Future<List<Map<String, dynamic>>>> _opcionesRelacion = {};
  bool _guardando = false;

  bool get _esNuevo => widget.registro == null;

  @override
  void initState() {
    super.initState();
    final r = widget.registro ?? {};
    for (final campo in widget.entidad.campos) {
      final valor = r[campo.nombre];
      switch (campo.tipo) {
        case TipoCampo.texto:
        case TipoCampo.entero:
        case TipoCampo.decimal:
          _controladores[campo.nombre] = TextEditingController(text: valor?.toString() ?? '');
          break;
        case TipoCampo.relacion:
          _valores[campo.nombre] = valor is Map ? valor['id'] : null;
          _opcionesRelacion[campo.nombre] = Api.listar(campo.rutaRelacion!);
          break;
        case TipoCampo.booleano:
          _valores[campo.nombre] = valor == true;
          break;
        default:
          _valores[campo.nombre] = valor?.toString();
      }
    }
  }

  @override
  void dispose() {
    for (final c in _controladores.values) {
      c.dispose();
    }
    super.dispose();
  }

  String _dosDigitos(int n) => n.toString().padLeft(2, '0');
  String _formatoFecha(DateTime d) => '${d.year}-${_dosDigitos(d.month)}-${_dosDigitos(d.day)}';
  String _formatoHora(TimeOfDay t) => '${_dosDigitos(t.hour)}:${_dosDigitos(t.minute)}:00';

  Future<void> _elegirFecha(Campo campo) async {
    final actual = DateTime.tryParse(_valores[campo.nombre]?.toString() ?? '') ?? DateTime.now();
    final fecha = await showDatePicker(
      context: context,
      initialDate: actual,
      firstDate: DateTime(1900),
      lastDate: DateTime(2200),
    );
    if (fecha == null || !mounted) return;
    if (campo.tipo == TipoCampo.fechaHora) {
      final hora = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(actual));
      if (hora == null) return;
      setState(() => _valores[campo.nombre] = '${_formatoFecha(fecha)}T${_formatoHora(hora)}');
    } else {
      setState(() => _valores[campo.nombre] = _formatoFecha(fecha));
    }
  }

  Future<void> _elegirHora(Campo campo) async {
    final hora = await showTimePicker(context: context, initialTime: TimeOfDay.now());
    if (hora == null) return;
    setState(() => _valores[campo.nombre] = _formatoHora(hora));
  }

  Map<String, dynamic> _armarDatos() {
    final datos = <String, dynamic>{};
    for (final campo in widget.entidad.campos) {
      switch (campo.tipo) {
        case TipoCampo.texto:
          final t = _controladores[campo.nombre]!.text;
          datos[campo.nombre] = t.isEmpty ? null : t;
          break;
        case TipoCampo.entero:
          datos[campo.nombre] = int.tryParse(_controladores[campo.nombre]!.text.trim());
          break;
        case TipoCampo.decimal:
          datos[campo.nombre] = double.tryParse(_controladores[campo.nombre]!.text.trim().replaceAll(',', '.'));
          break;
        case TipoCampo.relacion:
          final id = _valores[campo.nombre];
          datos[campo.nombre] = id == null ? null : {'id': id};
          break;
        default:
          datos[campo.nombre] = _valores[campo.nombre];
      }
    }
    return datos;
  }

  Future<void> _guardar() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _guardando = true);
    try {
      final datos = _armarDatos();
      if (_esNuevo) {
        await Api.crear(widget.entidad.ruta, datos);
      } else {
        await Api.actualizar(widget.entidad.ruta, widget.registro!['id'], datos);
      }
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.mensaje)));
    } finally {
      if (mounted) setState(() => _guardando = false);
    }
  }

  String? _validarObligatorio(Campo campo, dynamic valor) {
    if (!campo.obligatorio) return null;
    if (valor == null || (valor is String && valor.trim().isEmpty)) return 'Campo obligatorio';
    return null;
  }

  Widget _construirCampo(Campo campo) {
    switch (campo.tipo) {
      case TipoCampo.texto:
        return TextFormField(
          controller: _controladores[campo.nombre],
          decoration: InputDecoration(labelText: campo.etiqueta, border: const OutlineInputBorder()),
          validator: (v) => _validarObligatorio(campo, v),
        );
      case TipoCampo.entero:
        return TextFormField(
          controller: _controladores[campo.nombre],
          keyboardType: TextInputType.number,
          decoration: InputDecoration(labelText: campo.etiqueta, border: const OutlineInputBorder()),
          validator: (v) {
            final t = (v ?? '').trim();
            if (t.isEmpty) return _validarObligatorio(campo, null);
            return int.tryParse(t) == null ? 'Debe ser un número entero' : null;
          },
        );
      case TipoCampo.decimal:
        return TextFormField(
          controller: _controladores[campo.nombre],
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(labelText: campo.etiqueta, border: const OutlineInputBorder()),
          validator: (v) {
            final t = (v ?? '').trim().replaceAll(',', '.');
            if (t.isEmpty) return _validarObligatorio(campo, null);
            return double.tryParse(t) == null ? 'Debe ser un número' : null;
          },
        );
      case TipoCampo.booleano:
        return SwitchListTile(
          title: Text(campo.etiqueta),
          value: _valores[campo.nombre] == true,
          onChanged: (v) => setState(() => _valores[campo.nombre] = v),
        );
      case TipoCampo.fecha:
      case TipoCampo.fechaHora:
      case TipoCampo.hora:
        final valor = _valores[campo.nombre]?.toString();
        return FormField<String>(
          validator: (_) => _validarObligatorio(campo, _valores[campo.nombre]),
          builder: (estado) => InkWell(
            onTap: () => campo.tipo == TipoCampo.hora ? _elegirHora(campo) : _elegirFecha(campo),
            child: InputDecorator(
              decoration: InputDecoration(
                labelText: campo.etiqueta,
                border: const OutlineInputBorder(),
                errorText: estado.errorText,
                suffixIcon: Icon(campo.tipo == TipoCampo.hora ? Icons.access_time : Icons.calendar_today),
              ),
              child: Text(valor == null || valor.isEmpty ? 'Seleccionar' : valor),
            ),
          ),
        );
      case TipoCampo.opciones:
        return _combo<String>(
          campo,
          [for (final o in campo.opciones) DropdownMenuItem(value: o, child: Text(o))],
        );
      case TipoCampo.relacion:
        return FutureBuilder<List<Map<String, dynamic>>>(
          future: _opcionesRelacion[campo.nombre],
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return Text('${campo.etiqueta}: no se pudo cargar (${snapshot.error})');
            }
            if (!snapshot.hasData) return const LinearProgressIndicator();
            final items = [
              for (final r in snapshot.data!) DropdownMenuItem<dynamic>(value: r['id'], child: Text(resumenRegistro(r))),
            ];
            return _combo<dynamic>(campo, items);
          },
        );
    }
  }

  // Combo de selección compatible con todas las versiones de Flutter 3
  Widget _combo<T>(Campo campo, List<DropdownMenuItem<T>> items) {
    final actual = _valores[campo.nombre];
    final existe = items.any((i) => i.value == actual);
    return FormField<T>(
      validator: (_) => _validarObligatorio(campo, _valores[campo.nombre]),
      builder: (estado) => InputDecorator(
        decoration: InputDecoration(
          labelText: campo.etiqueta,
          border: const OutlineInputBorder(),
          errorText: estado.errorText,
        ),
        child: DropdownButtonHideUnderline(
          child: DropdownButton<T>(
            isExpanded: true,
            isDense: true,
            value: existe ? actual as T : null,
            hint: const Text('Seleccionar'),
            items: [
              if (!campo.obligatorio) DropdownMenuItem<T>(value: null, child: const Text('(ninguno)')),
              ...items,
            ],
            onChanged: (v) => setState(() => _valores[campo.nombre] = v),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('${_esNuevo ? 'Nuevo' : 'Editar'} ${widget.entidad.nombre}')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            for (final campo in widget.entidad.campos) ...[
              _construirCampo(campo),
              const SizedBox(height: 16),
            ],
            FilledButton.icon(
              onPressed: _guardando ? null : _guardar,
              icon: _guardando
                  ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.save),
              label: const Text('Guardar'),
            ),
          ],
        ),
      ),
    );
  }
}
