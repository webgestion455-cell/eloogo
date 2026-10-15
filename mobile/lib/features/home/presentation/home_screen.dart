import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';
import '../../workspaces/data/workspace_repository.dart';
import '../../workspaces/domain/workspace.dart';
import '../../modules/presentation/tenant_module_screen.dart';
import '../../notifications/presentation/notifications_screen.dart';
import '../../records/presentation/tenant_records_screen.dart';
import '../../messages/presentation/tenant_messages_screen.dart';
import '../../billing/presentation/billing_screen.dart';
import '../../support/presentation/tenant_support_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _tab = 0;
  late Future<List<Workspace>> _future;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    _future = WorkspaceRepository(
      Supabase.instance.client,
    ).getMyWorkspaces();
  }

  Future<void> _refresh() async {
    setState(_reload);
    await _future;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Row(children: [
        Container(
          width: 34, height: 34,
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              colors: [AppTheme.primary, AppTheme.accent],
            ),
            borderRadius: BorderRadius.circular(11),
          ),
          alignment: Alignment.center,
          child: const Text('E', style: TextStyle(
            color: Colors.white, fontSize: 20, fontWeight: FontWeight.w900,
          )),
        ),
        const SizedBox(width: 10),
        const Text('ElooGo', style: TextStyle(fontWeight: FontWeight.w900)),
      ]),
      actions: [
        IconButton(
          tooltip: 'Actualiser',
          onPressed: _refresh,
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: IndexedStack(
      index: _tab,
      children: [
        _WorkspacesPage(future: _future, onRefresh: _refresh, overview: true),
        _WorkspacesPage(future: _future, onRefresh: _refresh, overview: false),
        const _ProfilePage(),
      ],
    ),
    bottomNavigationBar: NavigationBar(
      selectedIndex: _tab,
      onDestinationSelected: (index) => setState(() => _tab = index),
      destinations: const [
        NavigationDestination(
          icon: Icon(Icons.grid_view_outlined),
          selectedIcon: Icon(Icons.grid_view_rounded),
          label: 'Accueil',
        ),
        NavigationDestination(
          icon: Icon(Icons.business_outlined),
          selectedIcon: Icon(Icons.business),
          label: 'Mes espaces',
        ),
        NavigationDestination(
          icon: Icon(Icons.person_outline),
          selectedIcon: Icon(Icons.person),
          label: 'Profil',
        ),
      ],
    ),
  );
}

class _WorkspacesPage extends StatelessWidget {
  const _WorkspacesPage({
    required this.future,
    required this.onRefresh,
    required this.overview,
  });
  final Future<List<Workspace>> future;
  final Future<void> Function() onRefresh;
  final bool overview;

  @override
  Widget build(BuildContext context) {
    final user = Supabase.instance.client.auth.currentUser;
    final fullName = user?.userMetadata?['full_name']?.toString().trim();
    final greeting = fullName == null || fullName.isEmpty
      ? (user?.email?.split('@').first ?? 'vous')
      : fullName.split(RegExp(r'\s+')).first;

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
        children: [
          Text(
            overview ? 'Bonjour, $greeting 👋' : 'Mes espaces',
            style: Theme.of(context).textTheme.headlineSmall?.copyWith(
              fontWeight: FontWeight.w900, letterSpacing: -0.5,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            overview
              ? 'Retrouvez vos activités professionnelles depuis un seul endroit.'
              : 'Les entreprises et équipes auxquelles votre compte a accès.',
            style: TextStyle(color: Colors.blueGrey.shade600, height: 1.45),
          ),
          if (overview) ...[
            const SizedBox(height: 22),
            Container(
              padding: const EdgeInsets.all(22),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [AppTheme.ink, AppTheme.primary],
                  begin: Alignment.topLeft, end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(22),
              ),
              child: const Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(Icons.auto_awesome, color: Color(0xFF8DE9DB), size: 26),
                  SizedBox(height: 18),
                  Text('Votre activité.\\nEn mouvement.',
                    style: TextStyle(
                      color: Colors.white, fontSize: 25, height: 1.15,
                      fontWeight: FontWeight.w900, letterSpacing: -0.5,
                    ),
                  ),
                  SizedBox(height: 10),
                  Text(
                    'Une expérience mobile conçue pour gérer vos espaces ElooGo.',
                    style: TextStyle(color: Color(0xFFDCE7FF), height: 1.4),
                  ),
                ],
              ),
            ),
          ],
          const SizedBox(height: 24),
          Text(overview ? 'Vos espaces' : 'Espaces associés au compte',
            style: Theme.of(context).textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 14),
          FutureBuilder<List<Workspace>>(
            future: future,
            builder: (context, snapshot) {
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Padding(
                  padding: EdgeInsets.all(36),
                  child: Center(child: CircularProgressIndicator()),
                );
              }
              if (snapshot.hasError) {
                return _InfoCard(
                  icon: Icons.cloud_off_outlined,
                  title: 'Espaces indisponibles',
                  message: 'Impossible de charger vos espaces. Vérifiez le réseau puis réessayez.',
                  action: onRefresh,
                );
              }
              final all = snapshot.data ?? const <Workspace>[];
              final items = overview ? all.take(3).toList() : all;
              if (items.isEmpty) {
                return const _InfoCard(
                  icon: Icons.business_outlined,
                  title: 'Aucun espace pour le moment',
                  message: 'Quand votre compte sera rattaché à une entreprise ElooGo, elle apparaîtra ici.',
                );
              }
              return Column(children: [
                for (final workspace in items) ...[
                  _WorkspaceCard(workspace: workspace),
                  const SizedBox(height: 12),
                ],
                if (overview && all.length > 3)
                  Text('+ ${all.length - 3} autre(s) espace(s)'),
              ]);
            },
          ),
        ],
      ),
    );
  }
}

class _WorkspaceCard extends StatelessWidget {
  const _WorkspaceCard({required this.workspace});
  final Workspace workspace;

  @override
  Widget build(BuildContext context) => Card(
    child: InkWell(
      borderRadius: BorderRadius.circular(20),
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => _WorkspaceDetailPage(workspace: workspace),
      )),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(children: [
          Container(
            width: 52, height: 52,
            decoration: BoxDecoration(
              color: AppTheme.primary.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(16),
            ),
            alignment: Alignment.center,
            child: Icon(_sectorIcon(workspace.sector),
              color: AppTheme.primary, size: 26),
          ),
          const SizedBox(width: 14),
          Expanded(child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(workspace.name, maxLines: 1, overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
              ),
              const SizedBox(height: 5),
              Text('${_sectorLabel(workspace.sector)} · ${_roleLabel(workspace.role, workspace.sector)}',
                style: TextStyle(color: Colors.blueGrey.shade600, fontSize: 12),
              ),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                decoration: BoxDecoration(
                  color: const Color(0xFF168568).withValues(alpha: 0.09),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(_statusLabel(workspace.status),
                  style: const TextStyle(
                    color: Color(0xFF168568), fontWeight: FontWeight.w700,
                    fontSize: 11,
                  ),
                ),
              ),
            ],
          )),
          const Icon(Icons.chevron_right, color: Colors.blueGrey),
        ]),
      ),
    ),
  );
}

class _WorkspaceDetailPage extends StatelessWidget {
  const _WorkspaceDetailPage({required this.workspace});
  final Workspace workspace;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Espace professionnel')),
    body: ListView(padding: const EdgeInsets.all(20), children: [
      Container(
        padding: const EdgeInsets.all(22),
        decoration: BoxDecoration(
          gradient: const LinearGradient(colors: [AppTheme.ink, AppTheme.primary]),
          borderRadius: BorderRadius.circular(22),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.business, color: Colors.white, size: 30),
          const SizedBox(height: 18),
          Text(workspace.name, style: const TextStyle(
            color: Colors.white, fontSize: 24, fontWeight: FontWeight.w900,
          )),
          const SizedBox(height: 8),
          Text('${_sectorLabel(workspace.sector)} · ${_roleLabel(workspace.role, workspace.sector)}',
            style: const TextStyle(color: Color(0xFFDCE7FF)),
          ),
        ]),
      ),
      const SizedBox(height: 22),
      Text('Modules activés', style: Theme.of(context).textTheme.titleLarge?.copyWith(
        fontWeight: FontWeight.w800,
      )),
      const SizedBox(height: 12),
      if (workspace.enabledModules.isEmpty)
        const _InfoCard(
          icon: Icons.widgets_outlined, title: 'Aucun module déclaré',
          message: 'Les modules disponibles dépendent de la configuration de cet espace.',
        )
      else
        Wrap(spacing: 8, runSpacing: 8, children: workspace.enabledModules.map(
          (module) => Chip(
            avatar: const Icon(Icons.check_circle_outline, size: 18),
            label: Text(_moduleLabel(module)),
          ),
        ).toList()),
      const SizedBox(height: 18),
      _WorkspaceQuickActions(workspace: workspace),
      const SizedBox(height: 18),
      const _InfoCard(
        icon: Icons.security_outlined, title: 'Accès protégé',
        message: 'Les données sont lues depuis le backend ElooGo et restent protégées par les règles d’accès du serveur.',
      ),
    ]),
  );
}

class _ProfilePage extends StatefulWidget {
  const _ProfilePage();

  @override
  State<_ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<_ProfilePage> {
  bool _saving = false;

  Future<void> _editProfile() async {
    final client = Supabase.instance.client;
    final user = client.auth.currentUser;
    if (user == null) return;
    final currentName = user.userMetadata?['full_name']?.toString() ?? '';
    final name = await showDialog<String>(
      context: context,
      builder: (_) => _EditProfileDialog(initialName: currentName),
    );
    if (name == null || name.trim().isEmpty) return;

    setState(() => _saving = true);
    try {
      await client.from('profiles').upsert({
        'id': user.id,
        'full_name': name.trim(),
      }, onConflict: 'id');
      await client.auth.updateUser(
        UserAttributes(data: {'full_name': name.trim()}),
      );
      if (mounted) {
        setState(() {});
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Profil mis à jour.')),
        );
      }
    } on AuthException {
      if (mounted) { _showProfileError('Votre session a expiré. Reconnectez-vous.'); }
    } catch (_) {
      if (mounted) {
        _showProfileError(
          'Impossible d’enregistrer le profil. Vérifiez la connexion et vos droits.',
        );
      }
    } finally {
      if (mounted) { setState(() => _saving = false); }
    }
  }

  void _showProfileError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = Supabase.instance.client.auth.currentUser;
    final email = user?.email ?? 'Compte ElooGo';
    final name = user?.userMetadata?['full_name']?.toString();
    final displayName = name == null || name.trim().isEmpty ? email : name;
    return ListView(padding: const EdgeInsets.all(20), children: [
      Text('Mon profil', style: Theme.of(context).textTheme.headlineSmall?.copyWith(
        fontWeight: FontWeight.w900,
      )),
      const SizedBox(height: 20),
      Card(child: Padding(
        padding: const EdgeInsets.all(20),
        child: Row(children: [
          CircleAvatar(radius: 28, child: Text(
            displayName.isEmpty ? 'E' : displayName.substring(0, 1).toUpperCase(),
            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
          )),
          const SizedBox(width: 14),
          Expanded(child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(displayName, style: const TextStyle(fontWeight: FontWeight.w800)),
              const SizedBox(height: 4),
              Text(email, style: TextStyle(color: Colors.blueGrey.shade600)),
            ],
          )),
        ]),
      )),
      const SizedBox(height: 12),
      OutlinedButton.icon(
        onPressed: _saving ? null : _editProfile,
        icon: _saving
            ? const SizedBox(width: 18, height: 18,
                child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.edit_outlined),
        label: Text(_saving ? 'Enregistrement…' : 'Modifier mon profil'),
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
      ),
      const SizedBox(height: 12),
      const Card(child: ListTile(
        leading: Icon(Icons.verified_user_outlined),
        title: Text('Compte sécurisé'),
        subtitle: Text('Authentification et sessions gérées par Supabase Auth'),
      )),
      const SizedBox(height: 24),
      OutlinedButton.icon(
        onPressed: () async {
          final ok = await showDialog<bool>(
            context: context,
            builder: (ctx) => AlertDialog(
              title: const Text('Se déconnecter ?'),
              content: const Text('Vous devrez vous reconnecter pour accéder à vos espaces.'),
              actions: [
                TextButton(onPressed: () => Navigator.pop(ctx, false),
                  child: const Text('Annuler')),
                FilledButton(onPressed: () => Navigator.pop(ctx, true),
                  child: const Text('Déconnexion')),
              ],
            ),
          );
          if (ok == true) {
            try {
              await Supabase.instance.client.auth.signOut();
            } catch (_) {
              if (mounted) { _showProfileError('La déconnexion a échoué. Réessayez.'); }
            }
          }
        },
        icon: const Icon(Icons.logout),
        label: const Text('Se déconnecter'),
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)),
      ),
    ]);
  }
}

class _EditProfileDialog extends StatefulWidget {
  const _EditProfileDialog({required this.initialName});
  final String initialName;

  @override
  State<_EditProfileDialog> createState() => _EditProfileDialogState();
}

class _EditProfileDialogState extends State<_EditProfileDialog> {
  late final TextEditingController _controller =
      TextEditingController(text: widget.initialName);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('Modifier mon profil'),
    content: TextField(
      controller: _controller,
      autofocus: true,
      textCapitalization: TextCapitalization.words,
      decoration: const InputDecoration(labelText: 'Nom complet'),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('Annuler'),
      ),
      FilledButton(
        onPressed: () {
          final name = _controller.text.trim();
          if (name.length < 2) return;
          Navigator.pop(context, name);
        },
        child: const Text('Enregistrer'),
      ),
    ],
  );
}

class _InfoCard extends StatelessWidget {
  const _InfoCard({
    required this.icon, required this.title, required this.message, this.action,
  });
  final IconData icon;
  final String title;
  final String message;
  final Future<void> Function()? action;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(22),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, color: AppTheme.primary, size: 28),
        const SizedBox(height: 14),
        Text(title, style: const TextStyle(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        Text(message, style: TextStyle(color: Colors.blueGrey.shade600)),
        if (action != null) ...[
          const SizedBox(height: 12),
          OutlinedButton(onPressed: action, child: const Text('Réessayer')),
        ],
      ]),
    ),
  );
}

String _sectorLabel(String s) => switch (s.toLowerCase()) {
  'restaurant' || 'restaurants' => 'Restaurant',
  'school' || 'education' => 'École',
  'clinic' || 'health' || 'healthcare' => 'Clinique',
  'hotel' || 'hospitality' => 'Hôtel',
  'construction' || 'building' => 'Construction',
  'commerce' || 'retail' || 'shop' => 'Commerce',
  _ => s.isEmpty ? 'Activité professionnelle' : s,
};

IconData _sectorIcon(String s) => switch (s.toLowerCase()) {
  'restaurant' || 'restaurants' => Icons.restaurant_outlined,
  'school' || 'education' => Icons.school_outlined,
  'clinic' || 'health' || 'healthcare' => Icons.medical_services_outlined,
  'hotel' || 'hospitality' => Icons.hotel_outlined,
  'construction' || 'building' => Icons.construction_outlined,
  'commerce' || 'retail' || 'shop' => Icons.storefront_outlined,
  _ => Icons.business_center_outlined,
};

String _roleLabel(String r, String sector) {
  final role = r.toLowerCase();
  final sectorLabels = <String, Map<String, String>>{
    'restaurant': {
      'owner': 'Propriétaire', 'manager': 'Manager', 'cashier': 'Caissier',
      'waiter': 'Serveur', 'kitchen': 'Cuisine', 'driver': 'Livreur',
    },
    'school': {
      'owner': 'Propriétaire', 'director': 'Directeur', 'teacher': 'Enseignant',
      'accountant': 'Comptable', 'secretary': 'Secrétaire',
    },
    'clinic': {
      'owner': 'Propriétaire', 'admin': 'Administrateur', 'doctor': 'Médecin',
      'nurse': 'Infirmier', 'reception': 'Accueil', 'accountant': 'Comptable',
    },
    'hotel': {
      'owner': 'Propriétaire', 'manager': 'Manager', 'reception': 'Réception',
      'housekeeping': 'Entretien', 'accountant': 'Comptable',
    },
    'construction': {
      'owner': 'Propriétaire', 'manager': 'Manager', 'site_manager': 'Chef de chantier',
      'sales': 'Commercial', 'accountant': 'Comptable',
    },
    'commerce': {
      'owner': 'Propriétaire', 'manager': 'Manager', 'seller': 'Vendeur',
      'stock': 'Magasinier', 'driver': 'Livreur', 'accountant': 'Comptable',
    },
  };
  return sectorLabels[sector]?[role] ?? switch (role) {
    'admin' || 'administrator' => 'Administrateur',
    'manager' => 'Gestionnaire',
    'staff' => 'Équipe',
    'viewer' => 'Consultation',
    _ => r,
  };
}

String _statusLabel(String s) => switch (s.toLowerCase()) {
  'active' => 'Actif',
  'pending' => 'En attente',
  'suspended' => 'Suspendu',
  _ => s,
};

String _moduleLabel(String s) => s
  .replaceAll('_', ' ')
  .replaceAll('-', ' ')
  .split(' ')
  .where((p) => p.isNotEmpty)
  .map((p) => p[0].toUpperCase() + p.substring(1))
  .join(' ');


class _WorkspaceQuickActions extends StatelessWidget {
  const _WorkspaceQuickActions({required this.workspace});
  final Workspace workspace;

  @override
  Widget build(BuildContext context) {
    final modules = workspace.enabledModules.map((m) => m.toLowerCase()).toSet();
    final showOrders = workspace.can('orders.view') &&
        modules.any((m) => ['orders', 'restaurant', 'delivery', 'commerce'].contains(m));
    final showReservations = workspace.can('reservations.manage') &&
        modules.any((m) => ['reservations', 'restaurant'].contains(m));
    final showMenu = workspace.can('menu.manage') &&
        modules.any((m) => ['menu', 'restaurant'].contains(m));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Accès rapides', style: Theme.of(context).textTheme.titleLarge?.copyWith(
          fontWeight: FontWeight.w800,
        )),
        const SizedBox(height: 12),
        Card(
          child: Column(
            children: [
              ListTile(
                leading: const Icon(Icons.folder_open_outlined),
                title: const Text('Dossiers & activités'),
                subtitle: const Text('Consulter les dossiers autorisés pour cet espace'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                  builder: (_) => TenantRecordsScreen(workspace: workspace),
                )),
              ),
              const Divider(height: 1),
              if (workspace.can('billing.manage')) ...[
                ListTile(
                  leading: const Icon(Icons.credit_card_outlined),
                  title: const Text('Abonnement & facturation'),
                  subtitle: const Text('Consulter le forfait et les factures'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => BillingScreen(workspace: workspace),
                  )),
                ),
                const Divider(height: 1),
              ],
              if (workspace.role.toLowerCase() == 'owner') ...[
                ListTile(
                  leading: const Icon(Icons.support_agent_outlined),
                  title: const Text('Support ElooGo'),
                  subtitle: const Text('Créer un ticket et suivre les réponses'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => TenantSupportScreen(workspace: workspace),
                  )),
                ),
                const Divider(height: 1),
              ],
              if (workspace.can('messages.view')) ...[
                ListTile(
                  leading: const Icon(Icons.forum_outlined),
                  title: const Text('Messagerie'),
                  subtitle: const Text('Échanger avec les membres et les clients'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => TenantMessagesScreen(workspace: workspace),
                  )),
                ),
                const Divider(height: 1),
              ],
              ListTile(
                leading: const Icon(Icons.notifications_outlined),
                title: const Text('Notifications'),
                subtitle: const Text('Voir les alertes adressées à votre compte'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                  builder: (_) => NotificationsScreen(workspace: workspace),
                )),
              ),
              if (showOrders) ...[
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.receipt_long_outlined),
                  title: const Text('Commandes'),
                  subtitle: const Text('Consulter les commandes récentes'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => TenantModuleScreen(
                      workspace: workspace, module: TenantModule.orders,
                    ),
                  )),
                ),
              ],
              if (showReservations) ...[
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.event_available_outlined),
                  title: const Text('Réservations'),
                  subtitle: const Text('Consulter les réservations'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => TenantModuleScreen(
                      workspace: workspace, module: TenantModule.reservations,
                    ),
                  )),
                ),
              ],
              if (showMenu) ...[
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.restaurant_menu_outlined),
                  title: const Text('Carte & produits'),
                  subtitle: const Text('Consulter les articles et leur disponibilité'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => TenantModuleScreen(
                      workspace: workspace, module: TenantModule.menu,
                    ),
                  )),
                ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}
