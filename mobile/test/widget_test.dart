import 'package:flutter_test/flutter_test.dart';
import 'package:eloogo_mobile/app/eloogo_app.dart';

void main() {
  testWidgets('shows configuration guidance when Supabase is not configured',
      (tester) async {
    await tester.pumpWidget(const ElooGoApp(isConfigured: false));

    expect(find.text('Configuration requise'), findsOneWidget);
    expect(find.textContaining('SUPABASE_URL'), findsOneWidget);
  });
}
