import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../workspaces/domain/workspace.dart';

enum TenantModule { orders, reservations, menu }

class TenantModuleScreen extends StatefulWidget {
  const TenantModuleScreen({
    super.key,
    required this.workspace,
    required this.module,
  });

  final Workspace workspace;
  final TenantModule module;

  @override
  State<TenantModuleScreen> createState() => _TenantModuleScreenState();
}

class _TenantModuleScreenState extends State<TenantModuleScreen> {
  late Future<List<Map<String, dynamic>>> _future;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    _future = _fetchRows();
  }

  Future<List<Map<String, dynamic>>> _fetchRows() async {
    final client = Supabase.instance.client;
    final query = switch (widget.module) {
      TenantModule.orders => client.from('orders').select(
          'id, number, status, type, customer_name, total, payment_status, payment_method, payment_reference, payment_mode, payment_flow, created_at',
        ),
      TenantModule.reservations => client.from('reservations').select(
          'id, customer_name, party_size, starts_at, status, created_at',
        ),
      TenantModule.menu => client.from('menu_items').select(
          'id, name, description, price, available, created_at',
        ),
    };
    final rows = await query
        .eq('tenant_id', widget.workspace.id)
        .order('created_at', ascending: false)
        .limit(200);
    final mapped = rows.map((row) => Map<String, dynamic>.from(row)).toList();
    if (widget.module != TenantModule.orders) {
      return mapped.take(50).toList(growable: false);
    }

    // Match the Web order queue: never surface an unpaid online order as ready
    // for work; cash orders and cancelled orders remain visible.
    final visibleOrders = mapped.where((order) {
      final status = (order['status'] ?? '').toString();
      final paymentStatus = (order['payment_status'] ?? '').toString();
      if (status == 'cancelled') return true;
      final flow = (order['payment_flow'] ?? '').toString();
      final method = (order['payment_method'] ?? '').toString();
      final reference = (order['payment_reference'] ?? '').toString();
      final mode = (order['payment_mode'] ?? '').toString();
      final resolvedFlow = ['cash', 'manual', 'online'].contains(flow)
          ? flow
          : method == 'cash'
              ? 'cash'
              : method == 'transfer' ||
                      (method == 'mobile_money' && reference.isEmpty && mode == 'direct')
                  ? 'manual'
                  : 'online';
      return resolvedFlow == 'cash' || paymentStatus == 'paid';
    }).toList(growable: false);
    return visibleOrders.take(50).toList(growable: false);
  }

  String get _title => switch (widget.module) {
        TenantModule.orders => 'Commandes',
        TenantModule.reservations => 'Réservations',
        TenantModule.menu => 'Carte & produits',
      };

  IconData get _icon => switch (widget.module) {
        TenantModule.orders => Icons.receipt_long_outlined,
        TenantModule.reservations => Icons.event_available_outlined,
        TenantModule.menu => Icons.restaurant_menu_outlined,
      };

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(_title)),
        body: RefreshIndicator(
          onRefresh: () async {
            setState(_reload);
            await _future;
          },
          child: FutureBuilder<List<Map<String, dynamic>>>(
            future: _future,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snapshot.hasError) {
                return ListView(
                  padding: const EdgeInsets.all(24),
                  children: [
                    const SizedBox(height: 80),
                    const Icon(Icons.cloud_off_outlined, size: 44),
                    const SizedBox(height: 16),
                    const Text(
                      'Données indisponibles',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Vérifiez votre connexion ou les droits d’accès de cet espace, puis réessayez.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 18),
                    FilledButton.icon(
                      onPressed: () => setState(_reload),
                      icon: const Icon(Icons.refresh),
                      label: const Text('Réessayer'),
                    ),
                  ],
                );
              }
              final rows = snapshot.data ?? const <Map<String, dynamic>>[];
              if (rows.isEmpty) {
                return ListView(
                  padding: const EdgeInsets.all(24),
                  children: [
                    const SizedBox(height: 70),
                    Icon(_icon, size: 48, color: AppTheme.primary),
                    const SizedBox(height: 16),
                    Text(
                      'Aucune donnée pour le moment',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w800,
                          ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Les données de ${widget.workspace.name} apparaîtront ici dès qu’elles existeront dans ElooGo.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                );
              }
              return ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: rows.length + 1,
                separatorBuilder: (_, __) => const SizedBox(height: 10),
                itemBuilder: (context, index) {
                  if (index == 0) {
                    return Padding(
                      padding: const EdgeInsets.fromLTRB(4, 2, 4, 8),
                      child: Text(
                        '${widget.workspace.name} · ${rows.length} élément(s) récent(s)',
                        style: TextStyle(color: Colors.blueGrey.shade600),
                      ),
                    );
                  }
                  return _rowCard(rows[index - 1]);
                },
              );
            },
          ),
        ),
      );

  Widget _rowCard(Map<String, dynamic> row) {
    final title = switch (widget.module) {
      TenantModule.orders => 'Commande #${row['number'] ?? '—'}',
      TenantModule.reservations => (row['customer_name'] ?? 'Réservation').toString(),
      TenantModule.menu => (row['name'] ?? 'Article').toString(),
    };
    final subtitle = switch (widget.module) {
      TenantModule.orders => [
          if ((row['customer_name'] ?? '').toString().trim().isNotEmpty)
            row['customer_name'].toString(),
          _label((row['type'] ?? '').toString()),
          'Paiement : ${_label((row['payment_status'] ?? 'inconnu').toString())}',
          _date(row['created_at']),
        ].where((part) => part.isNotEmpty).join(' · '),
      TenantModule.reservations => [
          '${row['party_size'] ?? 0} personne(s)',
          _date(row['starts_at']),
        ].join(' · '),
      TenantModule.menu => [
          if ((row['description'] ?? '').toString().trim().isNotEmpty)
            row['description'].toString(),
          row['available'] == true ? 'Disponible' : 'Indisponible',
        ].join(' · '),
    };
    final amount = row['total'] ?? row['price'];
    final trailing = widget.module == TenantModule.orders ||
            widget.module == TenantModule.menu
        ? Text(
            amount == null
                ? ''
                : '${_amount(amount)} ${widget.workspace.currency}',
            style: const TextStyle(fontWeight: FontWeight.w800),
          )
        : null;

    return Card(
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: CircleAvatar(
          backgroundColor: AppTheme.primary.withValues(alpha: 0.08),
          foregroundColor: AppTheme.primary,
          child: Icon(_icon),
        ),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 5),
          child: Text(subtitle),
        ),
        trailing: trailing,
        isThreeLine: subtitle.length > 48,
      ),
    );
  }
}

String _date(dynamic value) {
  if (value == null) return '';
  final parsed = DateTime.tryParse(value.toString())?.toLocal();
  if (parsed == null) return '';
  final day = parsed.day.toString().padLeft(2, '0');
  final month = parsed.month.toString().padLeft(2, '0');
  return '$day/$month/${parsed.year} · ${parsed.hour.toString().padLeft(2, '0')}:${parsed.minute.toString().padLeft(2, '0')}';
}

String _amount(dynamic value) {
  final parsed = num.tryParse(value.toString());
  if (parsed == null) return value.toString();
  return parsed.toStringAsFixed(parsed % 1 == 0 ? 0 : 2);
}

String _label(String value) {
  if (value.isEmpty) return '';
  final normalized = value.replaceAll('_', ' ').replaceAll('-', ' ');
  return normalized[0].toUpperCase() + normalized.substring(1);
}
