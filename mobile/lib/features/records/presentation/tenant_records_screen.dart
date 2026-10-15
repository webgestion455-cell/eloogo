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
  String? _savingId;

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
        .select('id, kind, title, status, amount, starts_at, created_at, data')
        .eq('tenant_id', widget.workspace.id)
        .order('updated_at', ascending: false)
        .limit(100);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<void> _editRecord(Map<String, dynamic> record) async {
    final kind = (record['kind'] ?? '').toString();
    if (!widget.workspace.can('rec.$kind')) return;
    final result = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (_) => _RecordEditDialog(
        record: record,
        currency: widget.workspace.currency,
      ),
    );
    if (result == null) return;

    final id = record['id']?.toString();
    if (id == null || id.isEmpty) return;
    setState(() => _savingId = id);
    try {
      await Supabase.instance.client
          .from('records')
          .update(result)
          .eq('id', id)
          .eq('tenant_id', widget.workspace.id)
          .eq('kind', kind);
      if (mounted) {
        setState(_reload);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Dossier mis à jour.')),
        );
      }
    } on AuthException {
      if (mounted) {
        _showError('Votre session a expiré. Reconnectez-vous.');
      }
    } catch (_) {
      if (mounted) {
        _showError('Impossible de modifier ce dossier. Vérifiez vos permissions et réessayez.');
      }
    } finally {
      if (mounted) setState(() => _savingId = null);
    }
  }

  void _showDetails(Map<String, dynamic> record) {
    final data = record['data'];
    final entries = data is Map
        ? data.entries.where((entry) => !_isSensitiveKey(entry.key.toString())).toList()
        : const [];
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  (record['title'] ?? 'Dossier').toString(),
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w900,
                      ),
                ),
                const SizedBox(height: 6),
                Text(_label((record['kind'] ?? '').toString()),
                    style: TextStyle(color: Colors.blueGrey.shade600)),
                const Divider(height: 24),
                _DetailLine(label: 'Statut', value: _display(record['status'])),
                _DetailLine(
                  label: 'Montant',
                  value: record['amount'] == null
                      ? '—'
                      : '${_formatAmount(record['amount'])} ${widget.workspace.currency}',
                ),
                _DetailLine(
                  label: 'Date',
                  value: _formatDate(record['starts_at'] ?? record['created_at']),
                ),
                for (final entry in entries)
                  _DetailLine(
                    label: _label(entry.key.toString()),
                    value: _display(entry.value),
                  ),
                if (entries.isEmpty) ...[
                  const SizedBox(height: 8),
                  const Text(
                    'Aucun détail supplémentaire disponible.',
                    style: TextStyle(color: Colors.blueGrey),
                  ),
                ],
                const SizedBox(height: 18),
                if (widget.workspace.can('rec.${record['kind']}'))
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.pop(context);
                        _editRecord(record);
                      },
                      icon: const Icon(Icons.edit_outlined),
                      label: const Text('Modifier les champs principaux'),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
    );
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
                  final record = rows[index - 1];
                  final id = record['id'].toString();
                  return _RecordCard(
                    record: record,
                    currency: widget.workspace.currency,
                    saving: _savingId == id,
                    canEdit: widget.workspace.can('rec.${record['kind']}'),
                    onTap: () => _showDetails(record),
                    onEdit: () => _editRecord(record),
                  );
                },
              );
            },
          ),
        ),
      );
}

class _RecordCard extends StatelessWidget {
  const _RecordCard({
    required this.record,
    required this.currency,
    required this.saving,
    required this.canEdit,
    required this.onTap,
    required this.onEdit,
  });
  final Map<String, dynamic> record;
  final String currency;
  final bool saving;
  final bool canEdit;
  final VoidCallback onTap;
  final VoidCallback onEdit;

  @override
  Widget build(BuildContext context) {
    final kind = (record['kind'] ?? '').toString();
    final status = (record['status'] ?? '').toString();
    final amount = record['amount'];
    final date = _formatDate(record['starts_at'] ?? record['created_at']);
    final data = record['data'];
    final summary = data is Map
        ? data.entries
            .where((entry) => !_isSensitiveKey(entry.key.toString()))
            .take(2)
            .map((entry) => '${_label(entry.key.toString())}: ${_display(entry.value)}')
            .join(' · ')
        : '';

    return Card(
      child: ListTile(
        onTap: onTap,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: CircleAvatar(
          backgroundColor: AppTheme.primary.withValues(alpha: 0.08),
          foregroundColor: AppTheme.primary,
          child: const Icon(Icons.folder_outlined),
        ),
        title: Text(
          (record['title'] ?? 'Dossier').toString(),
          style: const TextStyle(fontWeight: FontWeight.w800),
        ),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Text([
            _label(kind),
            if (status.isNotEmpty) _label(status),
            if (date.isNotEmpty) date,
            if (summary.isNotEmpty) summary,
          ].join(' · '), maxLines: 3, overflow: TextOverflow.ellipsis),
        ),
        trailing: saving
            ? const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            : canEdit
                ? IconButton(
                    tooltip: 'Modifier',
                    onPressed: onEdit,
                    icon: const Icon(Icons.edit_outlined),
                  )
                : amount == null
                    ? const Icon(Icons.chevron_right)
                    : Text(
                        '${_formatAmount(amount)} $currency',
                        style: const TextStyle(fontWeight: FontWeight.w800),
                      ),
      ),
    );
  }
}

class _RecordEditDialog extends StatefulWidget {
  const _RecordEditDialog({required this.record, required this.currency});
  final Map<String, dynamic> record;
  final String currency;

  @override
  State<_RecordEditDialog> createState() => _RecordEditDialogState();
}

class _RecordEditDialogState extends State<_RecordEditDialog> {
  late final TextEditingController _title = TextEditingController(
    text: (widget.record['title'] ?? '').toString(),
  );
  late final TextEditingController _amount = TextEditingController(
    text: widget.record['amount']?.toString() ?? '',
  );
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    _amount.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Modifier le dossier'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: _title,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(labelText: 'Titre'),
              ),
              if (widget.record['amount'] != null) ...[
                const SizedBox(height: 12),
                TextField(
                  controller: _amount,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(
                    labelText: 'Montant (${widget.currency})',
                  ),
                ),
              ],
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(_error!, style: const TextStyle(color: Colors.red)),
              ],
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Annuler'),
          ),
          FilledButton(
            onPressed: () {
              final title = _title.text.trim();
              if (title.length < 2) {
                setState(() => _error = 'Le titre doit contenir au moins 2 caractères.');
                return;
              }
              final updates = <String, dynamic>{'title': title};
              if (widget.record['amount'] != null) {
                final amount = num.tryParse(_amount.text.trim());
                if (amount == null || amount < 0) {
                  setState(() => _error = 'Saisissez un montant valide, supérieur ou égal à zéro.');
                  return;
                }
                updates['amount'] = amount;
              }
              Navigator.pop(context, updates);
            },
            child: const Text('Enregistrer'),
          ),
        ],
      );
}

class _DetailLine extends StatelessWidget {
  const _DetailLine({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    if (value.isEmpty || value == '—') return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 112,
            child: Text(label, style: TextStyle(color: Colors.blueGrey.shade600)),
          ),
          Expanded(child: Text(value, style: const TextStyle(fontWeight: FontWeight.w500))),
        ],
      ),
    );
  }
}

bool _isSensitiveKey(String key) {
  final normalized = key.toLowerCase();
  return ['password', 'secret', 'token', 'portal_code', 'pin', 'hash', 'credential']
      .any(normalized.contains);
}

String _display(dynamic value) {
  if (value == null) return '—';
  if (value is Map || value is List) return value.toString();
  final text = value.toString().trim();
  if (text.length > 120) return '${text.substring(0, 117)}…';
  return text.isEmpty ? '—' : text;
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
