import 'package:flutter_test/flutter_test.dart';
import 'package:eloogo_mobile/features/workspaces/domain/workspace.dart';

void main() {
  group('Workspace.fromRow', () {
    test('maps the membership and tenant details', () {
      final workspace = Workspace.fromRow({
        'tenant_id': 'tenant-1',
        'role': 'manager',
        'tenants': {
          'id': 'tenant-1',
          'name': 'Restaurant Démo',
          'sector': 'restaurant',
          'slug': 'restaurant-demo',
          'status': 'active',
          'currency': 'XOF',
          'enabled_modules': ['orders', 'menu'],
        },
      });

      expect(workspace.id, 'tenant-1');
      expect(workspace.name, 'Restaurant Démo');
      expect(workspace.sector, 'restaurant');
      expect(workspace.currency, 'XOF');
      expect(workspace.role, 'manager');
      expect(workspace.enabledModules, ['orders', 'menu']);
      expect(workspace.permissions, isEmpty);
      expect(workspace.can('orders.view'), isFalse);
    });

    test('rejects malformed tenant relations rather than inventing an ID', () {
      expect(
        () => Workspace.fromRow({
          'tenant_id': 'tenant-1',
          'role': 'member',
          'tenants': null,
        }),
        throwsFormatException,
      );
    });
  });
}
