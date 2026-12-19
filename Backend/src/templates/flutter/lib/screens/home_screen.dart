import 'package:flutter/material.dart';

import '../api.dart';
import '../config.dart';
import '../entidades.dart';
import 'lista_screen.dart';
import 'login_screen.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  Future<void> _salir(BuildContext context) async {
    await Api.cerrarSesion();
    if (!context.mounted) return;
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
      (_) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    final nombre = Api.usuario?['nombre']?.toString() ?? '';
    return Scaffold(
      appBar: AppBar(
        title: const Text(Config.nombreApp),
        actions: [
          IconButton(
            tooltip: 'Cerrar sesión',
            icon: const Icon(Icons.logout),
            onPressed: () => _salir(context),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (nombre.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text('Hola, $nombre', style: Theme.of(context).textTheme.titleLarge),
            ),
          for (final entidad in entidades)
            Card(
              child: ListTile(
                leading: const Icon(Icons.folder_open),
                title: Text(entidad.nombre),
                subtitle: Text('Gestionar ${entidad.nombre}'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => ListaScreen(entidad: entidad)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
