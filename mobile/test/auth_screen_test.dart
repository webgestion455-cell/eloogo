import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:eloogo_mobile/core/theme/app_theme.dart';
import 'package:eloogo_mobile/features/auth/presentation/auth_screen.dart';

void main() {
  testWidgets('auth screen shows ElooGo identity and native Google entry point',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: const AuthScreen(),
      ),
    );
    await tester.pump(const Duration(milliseconds: 950));

    expect(
      find.byWidgetPredicate(
        (widget) => widget is RichText && widget.text.toPlainText() == 'ElooGo',
      ),
      findsOneWidget,
    );
    expect(find.text('Toute votre activité. Un seul espace.'), findsOneWidget);
    expect(find.text('Continuer avec Google'), findsOneWidget);
    expect(find.text('Adresse e-mail'), findsOneWidget);
    expect(find.text('Mot de passe'), findsOneWidget);
    expect(find.text('Se connecter'), findsOneWidget);
  });

  testWidgets('registration mode reveals the name field and confirmation guidance',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: const AuthScreen(),
      ),
    );
    await tester.pump(const Duration(milliseconds: 950));
    final createAccount = find.text('Pas encore de compte ? Créer un compte');
    await tester.ensureVisible(createAccount);
    await tester.pumpAndSettle();
    await tester.tap(createAccount);
    await tester.pumpAndSettle();

    expect(find.text('Nom complet'), findsOneWidget);
    expect(find.text('Créer mon compte'), findsOneWidget);
    expect(find.textContaining('confirmation peut être requis'), findsOneWidget);
  });
}
