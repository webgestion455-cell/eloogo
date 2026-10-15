import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../workspaces/domain/workspace.dart';

class BillingScreen extends StatefulWidget {
  const BillingScreen({super.key, required this.workspace});
  final Workspace workspace;

  @override
  State<BillingScreen> createState() => _BillingScreenState();
}

class _BillingScreenState extends State<BillingScreen> {
  late Future<_BillingData> _future;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    _future = _load();
  }

  Future<_BillingData> _load() async {
    if (!widget.workspace.can('billing.manage')) {
      throw StateError('Permission billing.manage requise.');
    }
    final client = Supabase.instance.client;
    final results = await Future.wait([
      client
          .from('subscriptions')
          .select('id, plan_code, status, provider, current_period_end, cancel_at_period_end, billing_cycle, created_at')
          .eq('tenant_id', widget.workspace.id)
          .order('created_at', ascending: false)
          .limit(5),
      client
          .from('invoices')
          .select('id, amount, currency, status, period_end, created_at, hosted_url')
          .eq('tenant_id', widget.workspace.id)
          .order('created_at', ascending: false)
          .limit(20),
    ]);
    return _BillingData(
      subscriptions: results[0].map((row) => Map<String, dynamic>.from(row)).toList(),
      invoices: results[1].map((row) => Map<String, dynamic>.from(row)).toList(),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.workspace.can('billing.manage')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Abonnement & facturation')),
        body: const Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text('Votre rôle ne permet pas de consulter la facturation.',
                textAlign: TextAlign.center),
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Abonnement & facturation')),
      body: RefreshIndicator(
        onRefresh: () async {
          setState(_reload);
          await _future;
        },
        child: FutureBuilder<_BillingData>(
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
                  const Text('Facturation indisponible',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  const Text(
                    'Impossible de charger les informations de facturation. Réessayez plus tard.',
                    textAlign: TextAlign.center),
                  const SizedBox(height: 16),
                  FilledButton.icon(
                    onPressed: () => setState(_reload),
                    icon: const Icon(Icons.refresh),
                    label: const Text('Réessayer'),
                  ),
                ],
              );
            }

            final data = snapshot.data ?? const _BillingData(
              subscriptions: [], invoices: [],
            );
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Text('Abonnement', style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w800,
                )),
                const SizedBox(height: 12),
                if (data.subscriptions.isEmpty)
                  const _BillingEmpty(message: 'Aucun abonnement enregistré pour cet espace.')
                else
                  for (final subscription in data.subscriptions)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              const Icon(Icons.workspace_premium_outlined,
                                  color: AppTheme.primary),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  (subscription['plan_code'] ?? 'Plan ElooGo').toString().toUpperCase(),
                                  style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                                ),
                              ),
                              _StatusChip(value: (subscription['status'] ?? 'inconnu').toString()),
                            ]),
                            const SizedBox(height: 10),
                            Text('Cycle : ${_label((subscription['billing_cycle'] ?? '').toString())}'),
                            Text('Fournisseur : ${(subscription['provider'] ?? '—').toString()}'),
                            Text('Fin de période : ${_formatDate(subscription['current_period_end'])}'),
                            if (subscription['cancel_at_period_end'] == true)
                              const Padding(
                                padding: EdgeInsets.only(top: 8),
                                child: Text('Résiliation prévue en fin de période.',
                                    style: TextStyle(color: Colors.deepOrange)),
                              ),
                          ],
                        ),
                      ),
                    ),
                const SizedBox(height: 22),
                Text('Factures', style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w800,
                )),
                const SizedBox(height: 12),
                if (data.invoices.isEmpty)
                  const _BillingEmpty(message: 'Aucune facture disponible.')
                else
                  for (final invoice in data.invoices)
                    Card(
                      child: ListTile(
                        leading: const CircleAvatar(
                          backgroundColor: Color(0xFFEAF0FF),
                          foregroundColor: AppTheme.primary,
                          child: Icon(Icons.receipt_long_outlined),
                        ),
                        title: Text(
                          '${_amount(invoice['amount'])} ${invoice['currency'] ?? widget.workspace.currency}',
                          style: const TextStyle(fontWeight: FontWeight.w800),
                        ),
                        subtitle: Text([
                          'Statut : ${_label((invoice['status'] ?? 'inconnu').toString())}',
                          if (_formatDate(invoice['period_end']).isNotEmpty)
                            'Période : ${_formatDate(invoice['period_end'])}',
                          'Créée le ${_formatDate(invoice['created_at'])}',
                        ].join('\n')),
                        isThreeLine: true,
                      ),
                    ),
                const SizedBox(height: 12),
                const Text(
                  'Cette page présente les données enregistrées. Les changements de forfait et les paiements restent gérés par les parcours sécurisés existants du SaaS.',
                  style: TextStyle(color: Colors.blueGrey),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _BillingData {
  const _BillingData({required this.subscriptions, required this.invoices});
  final List<Map<String, dynamic>> subscriptions;
  final List<Map<String, dynamic>> invoices;
}

class _BillingEmpty extends StatelessWidget {
  const _BillingEmpty({required this.message});
  final String message;

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Text(message, style: TextStyle(color: Colors.blueGrey.shade600)),
        ),
      );
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.value});
  final String value;

  @override
  Widget build(BuildContext context) => Chip(
        label: Text(_label(value)),
        visualDensity: VisualDensity.compact,
        backgroundColor: value.toLowerCase() == 'active'
            ? const Color(0xFFE3F7EF)
            : const Color(0xFFF0F2F7),
      );
}

String _formatDate(dynamic value) {
  if (value == null) return '';
  final date = DateTime.tryParse(value.toString())?.toLocal();
  if (date == null) return '';
  return '${date.day.toString().padLeft(2, '0')}/${date.month.toString().padLeft(2, '0')}/${date.year}';
}

String _amount(dynamic value) {
  final amount = num.tryParse(value.toString());
  if (amount == null) return value.toString();
  return amount.toStringAsFixed(amount % 1 == 0 ? 0 : 2);
}

String _label(String value) {
  if (value.isEmpty) return '—';
  final normalized = value.replaceAll('_', ' ').replaceAll('-', ' ');
  return normalized[0].toUpperCase() + normalized.substring(1);
}
