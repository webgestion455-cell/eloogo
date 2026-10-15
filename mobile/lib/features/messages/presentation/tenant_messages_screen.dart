import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../workspaces/domain/workspace.dart';

class TenantMessagesScreen extends StatefulWidget {
  const TenantMessagesScreen({super.key, required this.workspace});
  final Workspace workspace;

  @override
  State<TenantMessagesScreen> createState() => _TenantMessagesScreenState();
}

class _TenantMessagesScreenState extends State<TenantMessagesScreen> {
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
    if (!widget.workspace.can('messages.view')) {
      throw StateError('Permission messages.view requise.');
    }
    final rows = await Supabase.instance.client
        .from('tenant_conversations')
        .select('id, type, title, status, last_message_at, last_message_preview, created_at')
        .eq('tenant_id', widget.workspace.id)
        .order('last_message_at', ascending: false)
        .limit(100);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.workspace.can('messages.view')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Messagerie')),
        body: const Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text('Vous ne disposez pas de la permission de consulter la messagerie.',
                textAlign: TextAlign.center),
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Messagerie')),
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
                  const Text('Messagerie indisponible',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  const Text(
                    'Impossible de charger les conversations autorisées. Vérifiez le réseau et réessayez.',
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

            final conversations =
                snapshot.data ?? const <Map<String, dynamic>>[];
            if (conversations.isEmpty) {
              return ListView(
                padding: const EdgeInsets.all(24),
                children: [
                  const SizedBox(height: 70),
                  const Icon(Icons.forum_outlined, size: 48, color: AppTheme.primary),
                  const SizedBox(height: 16),
                  Text('Aucune conversation',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w800,
                          )),
                  const SizedBox(height: 8),
                  const Text(
                    'Les conversations internes ou clients auxquelles votre rôle donne accès apparaîtront ici.',
                    textAlign: TextAlign.center),
                ],
              );
            }

            return ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: conversations.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (context, index) {
                final conversation = conversations[index];
                final title = (conversation['title'] ?? '').toString().trim();
                final type = (conversation['type'] ?? '').toString();
                return Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: AppTheme.primary.withValues(alpha: 0.08),
                      foregroundColor: AppTheme.primary,
                      child: Icon(type == 'customer_chat'
                          ? Icons.support_agent_outlined
                          : type == 'internal_group'
                              ? Icons.groups_outlined
                              : Icons.chat_bubble_outline),
                    ),
                    title: Text(
                      title.isEmpty ? _conversationType(type) : title,
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                    subtitle: Padding(
                      padding: const EdgeInsets.only(top: 5),
                      child: Text([
                        (conversation['last_message_preview'] ?? 'Aucun message').toString(),
                        _conversationType(type),
                        _formatDate(conversation['last_message_at']),
                      ].where((value) => value.isNotEmpty).join(' · '),
                      maxLines: 2, overflow: TextOverflow.ellipsis),
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () async {
                      final changed = await Navigator.of(context).push<bool>(
                        MaterialPageRoute(
                          builder: (_) => _ConversationThreadScreen(
                            workspace: widget.workspace,
                            conversation: conversation,
                          ),
                        ),
                      );
                      if (changed == true && mounted) setState(_reload);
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

class _ConversationThreadScreen extends StatefulWidget {
  const _ConversationThreadScreen({
    required this.workspace,
    required this.conversation,
  });
  final Workspace workspace;
  final Map<String, dynamic> conversation;

  @override
  State<_ConversationThreadScreen> createState() => _ConversationThreadScreenState();
}

class _ConversationThreadScreenState extends State<_ConversationThreadScreen> {
  final _messageController = TextEditingController();
  late Future<List<Map<String, dynamic>>> _future;
  bool _sending = false;

  String get _conversationId => widget.conversation['id'].toString();
  String get _type => (widget.conversation['type'] ?? '').toString();
  String get _status => (widget.conversation['status'] ?? 'open').toString();

  bool get _canSend => widget.workspace.can(
        _type == 'customer_chat' ? 'messages.manage' : 'messages.send',
      ) && _status != 'resolved';

  @override
  void initState() {
    super.initState();
    _reload();
  }

  @override
  void dispose() {
    _messageController.dispose();
    super.dispose();
  }

  void _reload() {
    _future = _load();
  }

  Future<List<Map<String, dynamic>>> _load() async {
    final rows = await Supabase.instance.client
        .from('tenant_messages')
        .select('id, sender_type, sender_id, body, created_at, edited_at, deleted_at')
        .eq('tenant_id', widget.workspace.id)
        .eq('conversation_id', _conversationId)
        .order('created_at');
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<void> _send() async {
    final body = _messageController.text.trim();
    if (!_canSend || body.isEmpty || body.length > 4000 || _sending) return;
    final client = Supabase.instance.client;
    final user = client.auth.currentUser;
    if (user == null) return;

    setState(() => _sending = true);
    try {
      await client.from('tenant_messages').insert({
        'conversation_id': _conversationId,
        'tenant_id': widget.workspace.id,
        'sender_type': 'member',
        'sender_id': user.id,
        'body': body,
      });
      _messageController.clear();
      if (mounted) {
        setState(_reload);
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Message envoyé.')),
        );
      }
    } on AuthException {
      if (mounted) _showError('Votre session a expiré. Reconnectez-vous.');
    } catch (_) {
      if (mounted) {
        _showError('Message non envoyé. Vérifiez votre accès à cette conversation et réessayez.');
      }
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
  Widget build(BuildContext context) {
    final title = (widget.conversation['title'] ?? '').toString().trim();
    return Scaffold(
      appBar: AppBar(
        title: Text(title.isEmpty ? _conversationType(_type) : title),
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
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text('Impossible de charger les messages.'),
                          const SizedBox(height: 12),
                          OutlinedButton(
                            onPressed: () => setState(_reload),
                            child: const Text('Réessayer'),
                          ),
                        ],
                      ),
                    ),
                  );
                }
                final messages = snapshot.data ?? const <Map<String, dynamic>>[];
                if (messages.isEmpty) {
                  return const Center(child: Text('Aucun message dans cette conversation.'));
                }
                return ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: messages.length,
                  itemBuilder: (context, index) {
                    final message = messages[index];
                    final mine = message['sender_type'] == 'member' &&
                        message['sender_id'] ==
                            Supabase.instance.client.auth.currentUser?.id;
                    final deleted = message['deleted_at'] != null;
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
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: const Color(0xFFE7EBF3)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              deleted ? 'Message supprimé' : (message['body'] ?? '').toString(),
                              style: TextStyle(
                                color: deleted ? Colors.blueGrey : AppTheme.ink,
                              ),
                            ),
                            const SizedBox(height: 5),
                            Text(
                              _formatDate(message['created_at']),
                              style: TextStyle(
                                fontSize: 10,
                                color: Colors.blueGrey.shade500,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                );
              },
            ),
          ),
          if (_canSend)
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 8, 12, 12),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _messageController,
                        minLines: 1,
                        maxLines: 4,
                        maxLength: 4000,
                        decoration: const InputDecoration(
                          hintText: 'Écrire un message…',
                          counterText: '',
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    IconButton.filled(
                      tooltip: 'Envoyer',
                      onPressed: _sending ? null : _send,
                      icon: _sending
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.send_rounded),
                    ),
                  ],
                ),
              ),
            )
          else
            SafeArea(
              top: false,
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Text(
                  _status == 'resolved'
                      ? 'Cette conversation est résolue.'
                      : 'Votre rôle ne permet pas d’envoyer un message ici.',
                  textAlign: TextAlign.center,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

String _conversationType(String type) => switch (type) {
      'customer_chat' => 'Chat client',
      'internal_group' => 'Groupe interne',
      'internal_direct' => 'Message direct',
      _ => 'Conversation',
    };

String _formatDate(dynamic value) {
  if (value == null) return '';
  final date = DateTime.tryParse(value.toString())?.toLocal();
  if (date == null) return '';
  final day = date.day.toString().padLeft(2, '0');
  final month = date.month.toString().padLeft(2, '0');
  final hour = date.hour.toString().padLeft(2, '0');
  final minute = date.minute.toString().padLeft(2, '0');
  return '$day/$month/\${date.year} · $hour:$minute';
}
