import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../workspaces/domain/workspace.dart';

class TenantRecordsScreen extends StatefulWidget {
  const TenantRecordsScreen({super.key, required this.workspace});
  final Workspace workspace;

  @override
  State<TenantRecordsScreen> createState() => _TenantRecordsScreenState();
}

class _TenantRecordsScreenState extends State<TenantRecordsScreen> {
  late Future<List<Map<String, dynamic>>> _future;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    _future = _load();
  }

  Future<List<Map<String, dynamic>>> _load() async {
    final rows = await Supabase.instance.client
        .from('records')
        .select('id, kind, title, status, amount, starts_at, created_at')
        .eq('tenant_id', widget.workspace.id)
        .order('updated_at', ascending: false)
        .limit(100);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Dossiers & activités')),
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
                    const SizedBox(height: 70),
                    const Icon(Icons.cloud_off_outlined, size: 44),
                    const SizedBox(height: 16),
                    const Text(
                      'Dossiers indisponibles',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Le serveur n’a pas pu charger les dossiers autorisés pour votre compte. Vérifiez le réseau puis réessayez.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 16),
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
                    const Icon(Icons.folder_open_outlined,
                        size: 48, color: AppTheme.primary),
                    const SizedBox(height: 16),
                    Text(
                      'Aucun dossier visible',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w800,
                          ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Aucun dossier accessible n’a été trouvé pour cet espace. Les autorisations sont appliquées par le serveur.',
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
                      padding: const EdgeInsets.fromLTRB(4, 0, 4, 8),
                      child: Text(
                        '${widget.workspace.name} · ${rows.length} dossier(s) accessible(s)',
                        style: TextStyle(color: Colors.blueGrey.shade600),
                      ),
                    );
                  }
                  return _RecordCard(
                    record: rows[index - 1],
                    currency: widget.workspace.currency,
                  );
                },
              );
            },
          ),
        ),
      );
}

class _RecordCard extends StatelessWidget {
  const _RecordCard({required this.record, required this.currency});
  final Map<String, dynamic> record;
  final String currency;

  @override
  Widget build(BuildContext context) {
    final kind = (record['kind'] ?? '').toString();
    final title = (record['title'] ?? 'Dossier').toString();
    final status = (record['status'] ?? '').toString();
    final amount = record['amount'];
    final date = _formatDate(record['starts_at'] ?? record['created_at']);

    return Card(
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: CircleAvatar(
          backgroundColor: AppTheme.primary.withValues(alpha: 0.08),
          foregroundColor: AppTheme.primary,
          child: const Icon(Icons.folder_outlined),
        ),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text([
            _label(kind),
            if (status.isNotEmpty) _label(status),
            if (date.isNotEmpty) date,
          ].join(' · ')),
        ),
        trailing: amount == null
            ? null
            : Text(
                '${_formatAmount(amount)} $currency',
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
      ),
    );
  }
}

String _formatDate(dynamic value) {
  if (value == null) return '';
  final date = DateTime.tryParse(value.toString())?.toLocal();
  if (date == null) return '';
  final day = date.day.toString().padLeft(2, '0');
  final month = date.month.toString().padLeft(2, '0');
  return '$day/$month/${date.year}';
}

String _formatAmount(dynamic value) {
  final amount = num.tryParse(value.toString());
  if (amount == null) return value.toString();
  return amount.toStringAsFixed(amount % 1 == 0 ? 0 : 2);
}

String _label(String value) {
  if (value.isEmpty) return '';
  final normalized = value.replaceAll('_', ' ').replaceAll('-', ' ');
  return normalized[0].toUpperCase() + normalized.substring(1);
}
