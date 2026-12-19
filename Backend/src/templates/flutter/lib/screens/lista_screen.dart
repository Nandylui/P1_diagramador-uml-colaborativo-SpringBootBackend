import 'package:flutter/material.dart';

import '../api.dart';
import '../modelo_base.dart';
import 'formulario_screen.dart';
import 'login_screen.dart';

class ListaScreen extends StatefulWidget {
  final Entidad entidad;
  const ListaScreen({super.key, required this.entidad});

  @override
  State<ListaScreen> createState() => _ListaScreenState();
}

class _ListaScreenState extends State<ListaScreen> {
  late Future<List<Map<String, dynamic>>> _registros;

  @override
  void initState() {
    super.initState();
    _registros = Api.listar(widget.entidad.ruta);
  }

  Future<void> _recargar() async {
    setState(() => _registros = Api.listar(widget.entidad.ruta));
    await _registros.catchError((_) => <Map<String, dynamic>>[]);
  }

  void _mostrarMensaje(String texto) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(texto)));
  }

  Future<void> _abrirFormulario([Map<String, dynamic>? registro]) async {
    final guardado = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => FormularioScreen(entidad: widget.entidad, registro: registro)),
    );
    if (guardado == true) _recargar();
  }

  Future<void> _eliminar(Map<String, dynamic> registro) async {
    final confirmar = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Eliminar'),
        content: Text('¿Eliminar ${resumenRegistro(registro)}?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancelar')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Eliminar')),
        ],
      ),
    );
    if (confirmar != true) return;
    try {
      await Api.eliminar(widget.entidad.ruta, registro['id']);
      _mostrarMensaje('Registro eliminado');
      _recargar();
    } on ApiException catch (e) {
      _mostrarMensaje(e.mensaje);
    }
  }

  @override
  Widget build(BuildContext context) {
    final campos = widget.entidad.campos.take(3).toList();
    return Scaffold(
      appBar: AppBar(title: Text(widget.entidad.nombre)),
      floatingActionButton: FloatingActionButton(
        onPressed: () => _abrirFormulario(),
        child: const Icon(Icons.add),
      ),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _registros,
        builder: (context, snapshot) {
          if (snapshot.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snapshot.hasError) {
            final error = snapshot.error;
            final sesionVencida = error is ApiException && error.noAutorizado;
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(error.toString(), textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    sesionVencida
                        ? FilledButton(
                            onPressed: () async {
                              await Api.cerrarSesion();
                              if (!context.mounted) return;
                              Navigator.of(context).pushAndRemoveUntil(
                                MaterialPageRoute(builder: (_) => const LoginScreen()),
                                (_) => false,
                              );
                            },
                            child: const Text('Iniciar sesión de nuevo'),
                          )
                        : FilledButton(onPressed: _recargar, child: const Text('Reintentar')),
                  ],
                ),
              ),
            );
          }
          final registros = snapshot.data ?? [];
          if (registros.isEmpty) {
            return RefreshIndicator(
              onRefresh: _recargar,
              child: ListView(
                children: const [
                  SizedBox(height: 120),
                  Center(child: Text('No hay registros. Toca + para crear uno.')),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: _recargar,
            child: ListView.separated(
              itemCount: registros.length,
              separatorBuilder: (_, __) => const Divider(height: 1),
              itemBuilder: (context, i) {
                final r = registros[i];
                return ListTile(
                  title: Text(resumenRegistro(r)),
                  subtitle: Text(
                    campos.map((c) => '${c.etiqueta}: ${valorComoTexto(r[c.nombre])}').join('\n'),
                  ),
                  isThreeLine: campos.length > 1,
                  onTap: () => _abrirFormulario(r),
                  trailing: IconButton(
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () => _eliminar(r),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}
