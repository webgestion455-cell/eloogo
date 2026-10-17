import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:eloogo_mobile/core/theme/app_theme.dart';
import 'package:eloogo_mobile/features/onboarding/presentation/onboarding_screen.dart';

void main() {
  testWidgets('onboarding presents the three ElooGo value slides and completes',
      (tester) async {
    var completed = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: OnboardingScreen(onComplete: () => completed = true),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Votre activité,\ntoujours avec vous.'), findsOneWidget);
    expect(find.text('Continuer'), findsOneWidget);

    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Vos espaces.\nVos collaborateurs.'), findsOneWidget);

    await tester.tap(find.text('Continuer'));
    await tester.pumpAndSettle();
    expect(find.text('Simple à utiliser.\nProtégé par conception.'), findsOneWidget);

    await tester.tap(find.text('Commencer avec ElooGo'));
    await tester.pump();
    expect(completed, isTrue);
  });

  testWidgets('onboarding can be skipped', (tester) async {
    var completed = false;
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light,
        home: OnboardingScreen(onComplete: () => completed = true),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Passer'));
    await tester.pump();
    expect(completed, isTrue);
  });
}
