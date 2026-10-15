import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../workspaces/domain/workspace.dart';

class TenantSupportScreen extends StatefulWidget {
  const TenantSupportScreen({super.key, required this.workspace});
  final Workspace workspace;

  @override
  State<TenantSupportScreen> createState() => _TenantSupportScreenState();
}

class _TenantSupportScreenState extends State<TenantSupportScreen> {
  late Future<List<Map<String, dynamic>>> _future;
  bool _creating = false;

  bool get _isOwner => widget.workspace.role.toLowerCase() == 'owner';

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    _future = _load();
  }

  Future<List<Map<String, dynamic>>> _load() async {
    if (!_isOwner) { throw StateError('Seul le propriétaire peut contacter le support.'); }
    final rows = await Supabase.instance.client
        .from('eloogo_support_conversations')
        .select('id, subject, status, category, priority, last_message_at, last_message_preview, created_at')
        .eq('tenant_id', widget.workspace.id)
        .order('last_message_at', ascending: false)
        .limit(50);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<void> _newTicket() async {
    final ticket = await showDialog<_NewTicket>(
      context: context,
      builder: (_) => const _NewTicketDialog(),
    );
    if (ticket == null) return;
    final client = Supabase.instance.client;
    final user = client.auth.currentUser;
    if (user == null) {
      _showMessage('Votre session a expiré. Reconnectez-vous.');
      return;
    }

    setState(() => _creating = true);
    Map<String, dynamic>? created;
    try {
      created = await client
          .from('eloogo_support_conversations')
          .insert({
            'tenant_id': widget.workspace.id,
            'created_by': user.id,
            'subject': ticket.subject,
            'category': ticket.category,
            'priority': ticket.priority,
          })
          .select('id, subject, status, category, priority, last_message_at, last_message_preview, created_at')
          .single();

      try {
        await client.from('eloogo_support_messages').insert({
          'conversation_id': created['id'],
          'tenant_id': widget.workspace.id,
          'sender_id': user.id,
          'sender_type': 'business',
          'body': ticket.message,
        });
      } catch (_) {
        if (mounted) {
          _showMessage('Le ticket est créé, mais le premier message n’a pas été envoyé. Ouvrez le ticket pour réessayer.');
        }
      }

      if (mounted) {
        setState(_reload);
        await Navigator.of(context).push<bool>(
          MaterialPageRoute(
            builder: (_) => _SupportThreadScreen(
              workspace: widget.workspace,
              conversation: Map<String, dynamic>.from(created!),
            ),
          ),
        );
        if (mounted) { setState(_reload); }
      }
    } on AuthException {
      if (mounted) { _showMessage('Votre session a expiré. Reconnectez-vous.'); }
    } catch (_) {
      if (mounted) { _showMessage('Impossible de créer le ticket. Vérifiez votre connexion et réessayez.'); }
    } finally {
      if (mounted) { setState(() => _creating = false); }
    }
  }

  void _showMessage(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!_isOwner) {
      return Scaffold(
        appBar: AppBar(title: const Text('Support ElooGo')),
        body: const Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text('Le support de la plateforme est accessible au propriétaire de l’espace.',
                textAlign: TextAlign.center),
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Support ElooGo')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _creating ? null : _newTicket,
        icon: _creating
            ? const SizedBox(width: 18, height: 18,
                child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.add),
        label: Text(_creating ? 'Création…' : 'Nouveau ticket'),
      ),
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
                  const Icon(Icons.support_agent_outlined, size: 48),
                  const SizedBox(height: 14),
                  const Text('Support indisponible', textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  const Text('Impossible de charger vos tickets. Vérifiez la connexion puis réessayez.',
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

            final tickets = snapshot.data ?? const <Map<String, dynamic>>[];
            if (tickets.isEmpty) {
              return ListView(
                padding: const EdgeInsets.all(24),
                children: [
                  const SizedBox(height: 70),
                  const Icon(Icons.support_agent_outlined, size: 48,
                      color: AppTheme.primary),
                  const SizedBox(height: 16),
                  Text('Aucun ticket de support',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w800,
                          )),
                  const SizedBox(height: 8),
                  const Text('Créez un ticket pour contacter l’équipe ElooGo.',
                      textAlign: TextAlign.center),
                ],
              );
            }

            return ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              itemCount: tickets.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (context, index) {
                final ticket = tickets[index];
                return Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: AppTheme.primary.withValues(alpha: 0.08),
                      foregroundColor: AppTheme.primary,
                      child: const Icon(Icons.support_agent_outlined),
                    ),
                    title: Text((ticket['subject'] ?? 'Ticket de support').toString(),
                        style: const TextStyle(fontWeight: FontWeight.w800)),
                    subtitle: Padding(
                      padding: const EdgeInsets.only(top: 5),
                      child: Text([
                        _label((ticket['status'] ?? '').toString()),
                        'Priorité : ${_label((ticket['priority'] ?? '').toString())}',
                        (ticket['last_message_preview'] ?? 'Aucun message').toString(),
                        _formatDate(ticket['last_message_at']),
                      ].where((value) => value.isNotEmpty).join(' · '),
                      maxLines: 3, overflow: TextOverflow.ellipsis),
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () async {
                      await Navigator.of(context).push<bool>(
                        MaterialPageRoute(
                          builder: (_) => _SupportThreadScreen(
                            workspace: widget.workspace,
                            conversation: ticket,
                          ),
                        ),
                      );
                      if (mounted) setState(_reload);
                    },
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}

class _SupportThreadScreen extends StatefulWidget {
  const _SupportThreadScreen({required this.workspace, required this.conversation});
  final Workspace workspace;
  final Map<String, dynamic> conversation;

  @override
  State<_SupportThreadScreen> createState() => _SupportThreadScreenState();
}

class _SupportThreadScreenState extends State<_SupportThreadScreen> {
  final _controller = TextEditingController();
  late Future<List<Map<String, dynamic>>> _future;
  bool _sending = false;

  String get _id => widget.conversation['id'].toString();
  String get _status => (widget.conversation['status'] ?? 'open').toString();
  bool get _canReply => ['open', 'in_progress', 'waiting'].contains(_status);

  @override
  void initState() {
    super.initState();
    _reload();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _reload() {
    _future = _load();
  }

  Future<List<Map<String, dynamic>>> _load() async {
    final rows = await Supabase.instance.client
        .from('eloogo_support_messages')
        .select('id, sender_id, sender_type, body, created_at')
        .eq('tenant_id', widget.workspace.id)
        .eq('conversation_id', _id)
        .order('created_at');
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<void> _send() async {
    final body = _controller.text.trim();
    if (!_canReply || body.isEmpty || body.length > 4000 || _sending) return;
    final user = Supabase.instance.client.auth.currentUser;
    if (user == null) return;
    setState(() => _sending = true);
    try {
      await Supabase.instance.client.from('eloogo_support_messages').insert({
        'conversation_id': _id,
        'tenant_id': widget.workspace.id,
        'sender_id': user.id,
        'sender_type': 'business',
        'body': body,
      });
      _controller.clear();
      if (mounted) setState(_reload);
    } on AuthException {
      if (mounted) { _showError('Votre session a expiré. Reconnectez-vous.'); }
    } catch (_) {
      if (mounted) { _showError('Message non envoyé. Vérifiez le statut du ticket et réessayez.'); }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          title: Text((widget.conversation['subject'] ?? 'Support ElooGo').toString()),
        ),
        body: Column(
          children: [
            Expanded(
              child: FutureBuilder<List<Map<String, dynamic>>>(
                future: _future,
                builder: (context, snapshot) {
                  if (snapshot.connectionState == ConnectionState.waiting) {
                    return const Center(child: CircularProgressIndicator());
                  }
                  if (snapshot.hasError) {
                    return Center(
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        const Text('Impossible de charger les messages.'),
                        const SizedBox(height: 12),
                        OutlinedButton(
                          onPressed: () => setState(_reload),
                          child: const Text('Réessayer'),
                        ),
                      ]),
                    );
                  }
                  final messages = snapshot.data ?? const <Map<String, dynamic>>[];
                  if (messages.isEmpty) {
                    return const Center(child: Text('Aucun message dans ce ticket.'));
                  }
                  return ListView.builder(
                    padding: const EdgeInsets.all(16),
                    itemCount: messages.length,
                    itemBuilder: (context, index) {
                      final message = messages[index];
                      final mine = message['sender_id'] ==
                          Supabase.instance.client.auth.currentUser?.id;
                      return Align(
                        alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                        child: Container(
                          constraints: const BoxConstraints(maxWidth: 320),
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: mine
                                ? AppTheme.primary.withValues(alpha: 0.10)
                                : Colors.white,
                            border: Border.all(color: const Color(0xFFE7EBF3)),
                            borderRadius: BorderRadius.circular(16),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text((message['body'] ?? '').toString()),
                              const SizedBox(height: 5),
                              Text(_formatDate(message['created_at']),
                                  style: TextStyle(fontSize: 10, color: Colors.blueGrey.shade500)),
                            ],
                          ),
                        ),
                      );
                    },
                  );
                },
              ),
            ),
            if (_canReply)
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _controller,
                          minLines: 1,
                          maxLines: 4,
                          maxLength: 4000,
                          decoration: const InputDecoration(
                            hintText: 'Votre message au support…',
                            counterText: '',
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      IconButton.filled(
                        tooltip: 'Envoyer',
                        onPressed: _sending ? null : _send,
                        icon: _sending
                            ? const SizedBox(width: 18, height: 18,
                                child: CircularProgressIndicator(strokeWidth: 2))
                            : const Icon(Icons.send_rounded),
                      ),
                    ],
                  ),
                ),
              )
            else
              const SafeArea(
                top: false,
                child: Padding(
                  padding: EdgeInsets.all(12),
                  child: Text('Ce ticket est fermé.'),
                ),
              ),
          ],
        ),
      );
}

class _NewTicket {
  const _NewTicket({
    required this.subject,
    required this.category,
    required this.priority,
    required this.message,
  });
  final String subject;
  final String category;
  final String priority;
  final String message;
}

class _NewTicketDialog extends StatefulWidget {
  const _NewTicketDialog();

  @override
  State<_NewTicketDialog> createState() => _NewTicketDialogState();
}

class _NewTicketDialogState extends State<_NewTicketDialog> {
  final _formKey = GlobalKey<FormState>();
  final _subject = TextEditingController();
  final _message = TextEditingController();
  String _category = 'general';
  String _priority = 'normal';

  @override
  void dispose() {
    _subject.dispose();
    _message.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Contacter le support'),
        content: Form(
          key: _formKey,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextFormField(
                  controller: _subject,
                  decoration: const InputDecoration(labelText: 'Sujet'),
                  validator: (value) => (value ?? '').trim().length < 4
                      ? 'Décrivez le sujet en 4 caractères minimum.'
                      : null,
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _category,
                  decoration: const InputDecoration(labelText: 'Catégorie'),
                  items: const [
                    DropdownMenuItem(value: 'general', child: Text('Général')),
                    DropdownMenuItem(value: 'billing', child: Text('Facturation')),
                    DropdownMenuItem(value: 'technical', child: Text('Technique')),
                    DropdownMenuItem(value: 'account', child: Text('Compte')),
                  ],
                  onChanged: (value) {
                    if (value != null) { setState(() => _category = value); }
                  },
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _priority,
                  decoration: const InputDecoration(labelText: 'Priorité'),
                  items: const [
                    DropdownMenuItem(value: 'low', child: Text('Faible')),
                    DropdownMenuItem(value: 'normal', child: Text('Normale')),
                    DropdownMenuItem(value: 'high', child: Text('Élevée')),
                  ],
                  onChanged: (value) {
                    if (value != null) { setState(() => _priority = value); }
                  },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _message,
                  minLines: 3,
                  maxLines: 5,
                  maxLength: 4000,
                  decoration: const InputDecoration(labelText: 'Message'),
                  validator: (value) => (value ?? '').trim().isEmpty
                      ? 'Le message est obligatoire.'
                      : null,
                ),
              ],
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Annuler'),
          ),
          FilledButton(
            onPressed: () {
              if (!_formKey.currentState!.validate()) return;
              Navigator.pop(
                context,
                _NewTicket(
                  subject: _subject.text.trim(),
                  category: _category,
                  priority: _priority,
                  message: _message.text.trim(),
                ),
              );
            },
            child: const Text('Créer le ticket'),
          ),
        ],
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

String _label(String value) {
  if (value.isEmpty) return '';
  final normalized = value.replaceAll('_', ' ').replaceAll('-', ' ');
  return normalized[0].toUpperCase() + normalized.substring(1);
}
