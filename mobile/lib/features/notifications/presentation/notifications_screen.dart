import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../workspaces/domain/workspace.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key, required this.workspace});
  final Workspace workspace;

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late Future<List<Map<String, dynamic>>> _future;
  String? _updatingId;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    _future = _load();
  }

  List<Map<String, dynamic>> _dedupe(List<Map<String, dynamic>> rows) {
    final sorted = [...rows]..sort((a, b) => DateTime.parse(b['created_at'].toString()).compareTo(DateTime.parse(a['created_at'].toString())));
    final seen = <String, DateTime>{};
    return sorted.where((row) {
      final key = [row['event_key'] ?? '', row['entity_id'] ?? '', row['title'] ?? '', row['body'] ?? '', row['action_url'] ?? ''].join('|');
      final timestamp = DateTime.tryParse(row['created_at'].toString());
      if (timestamp == null) return true;
      final previous = seen[key];
      seen[key] = timestamp;
      return previous == null || timestamp.isBefore(previous.subtract(const Duration(seconds: 2))) || timestamp.isAfter(previous.add(const Duration(seconds: 2)));
    }).toList();
  }

  Future<List<Map<String, dynamic>>> _load() async {
    final client = Supabase.instance.client;
    final user = client.auth.currentUser;
    if (user == null) { throw const AuthException('Session expirée. Reconnectez-vous.'); }

    final rows = await client
        .from('notifications')
        .select('id, title, body, event_key, entity_id, action_url, created_at, read_at')
        .eq('tenant_id', widget.workspace.id)
        .eq('user_id', user.id)
        .order('created_at', ascending: false)
        .limit(100);
    return _dedupe(rows.map((row) => Map<String, dynamic>.from(row)).toList());
  }

  Future<void> _markRead(Map<String, dynamic> notification) async {
    if (notification['read_at'] != null) return;
    final client = Supabase.instance.client;
    final user = client.auth.currentUser;
    if (user == null) return;

    final id = notification['id'].toString();
    setState(() => _updatingId = id);
    try {
      await client
          .from('notifications')
          .update({'read_at': DateTime.now().toUtc().toIso8601String()})
          .eq('id', id)
          .eq('tenant_id', widget.workspace.id)
          .eq('user_id', user.id);
      if (mounted) { setState(_reload); }
    } on AuthException {
      if (mounted) { _showMessage('Votre session a expiré. Reconnectez-vous.'); }
    } catch (_) {
      if (mounted) { _showMessage('Impossible de mettre à jour la notification. Réessayez.'); }
    } finally {
      if (mounted) { setState(() => _updatingId = null); }
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Notifications')),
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
                    const SizedBox(height: 14),
                    const Text(
                      'Notifications indisponibles',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Vérifiez votre connexion et vos droits d’accès, puis réessayez.',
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

              final notifications =
                  snapshot.data ?? const <Map<String, dynamic>>[];
              if (notifications.isEmpty) {
                return ListView(
                  padding: const EdgeInsets.all(24),
                  children: [
                    const SizedBox(height: 70),
                    const Icon(Icons.notifications_none, size: 48,
                        color: AppTheme.primary),
                    const SizedBox(height: 16),
                    Text(
                      'Vous êtes à jour',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w800,
                          ),
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Les notifications adressées à votre compte pour cet espace apparaîtront ici.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                );
              }

              final unread = notifications
                  .where((item) => item['read_at'] == null)
                  .length;
              return ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(4, 0, 4, 12),
                    child: Text(
                      unread == 0
                          ? 'Toutes les notifications ont été lues'
                          : '$unread notification(s) non lue(s)',
                      style: TextStyle(color: Colors.blueGrey.shade600),
                    ),
                  ),
                  for (final notification in notifications) ...[
                    Card(
                      child: ListTile(
                        onTap: () => _markRead(notification),
                        leading: CircleAvatar(
                          backgroundColor: notification['read_at'] == null
                              ? AppTheme.primary.withValues(alpha: 0.10)
                              : Colors.blueGrey.withValues(alpha: 0.08),
                          child: _updatingId == notification['id'].toString()
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : Icon(
                                  notification['read_at'] == null
                                      ? Icons.notifications_active_outlined
                                      : Icons.notifications_none,
                                  color: AppTheme.primary,
                                ),
                        ),
                        title: Text(
                          (notification['title'] ?? 'Notification').toString(),
                          style: TextStyle(
                            fontWeight: notification['read_at'] == null
                                ? FontWeight.w800
                                : FontWeight.w500,
                          ),
                        ),
                        subtitle: Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Text(
                            [
                              (notification['body'] ?? '').toString(),
                              _formatDate(notification['created_at']),
                            ].where((value) => value.isNotEmpty).join('\n'),
                          ),
                        ),
                        isThreeLine: true,
                        trailing: notification['read_at'] == null
                            ? const Icon(Icons.circle, size: 9,
                                color: AppTheme.primary)
                            : null,
                      ),
                    ),
                    const SizedBox(height: 10),
                  ],
                ],
              );
            },
          ),
        ),
      );
}

String _formatDate(dynamic value) {
  if (value == null) return '';
  final date = DateTime.tryParse(value.toString())?.toLocal();
  if (date == null) return '';
  final day = date.day.toString().padLeft(2, '0');
  final month = date.month.toString().padLeft(2, '0');
  final hour = date.hour.toString().padLeft(2, '0');
  final minute = date.minute.toString().padLeft(2, '0');
  return '$day/$month/${date.year} · $hour:$minute';
}
