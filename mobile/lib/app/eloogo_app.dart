import 'dart:async';

import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/theme/app_theme.dart';
import '../core/widgets/eloogo_brand_mark.dart';
import '../features/auth/presentation/auth_screen.dart';
import '../features/auth/presentation/reset_password_screen.dart';
import '../features/home/presentation/home_screen.dart';
import '../features/onboarding/presentation/onboarding_screen.dart';

class ElooGoApp extends StatelessWidget {
  const ElooGoApp({super.key, required this.isConfigured});
  final bool isConfigured;

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'ElooGo',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light,
        home: isConfigured
            ? const _StartupGate()
            : const _ConfigurationRequiredScreen(),
      );
}


class _StartupGate extends StatefulWidget {
  const _StartupGate();

  @override
  State<_StartupGate> createState() => _StartupGateState();
}

class _StartupGateState extends State<_StartupGate> {
  bool _loading = true;
  bool _onboardingComplete = false;

  @override
  void initState() {
    super.initState();
    _restoreOnboarding();
  }

  Future<void> _restoreOnboarding() async {
    try {
      final preferences = await SharedPreferences.getInstance();
      _onboardingComplete =
          preferences.getBool('eloogo.onboarding.complete.v1') ?? false;
    } catch (_) {
      // A local-preferences failure must never prevent account access.
      _onboardingComplete = true;
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _completeOnboarding() async {
    if (mounted) setState(() => _onboardingComplete = true);
    try {
      final preferences = await SharedPreferences.getInstance();
      await preferences.setBool('eloogo.onboarding.complete.v1', true);
    } catch (_) {
      // Continue into the app even if the OS cannot persist this preference.
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const _BrandLoadingScreen();
    if (!_onboardingComplete) {
      return OnboardingScreen(
        onComplete: () => unawaited(_completeOnboarding()),
      );
    }
    return const _AuthGate();
  }
}

class _AuthGate extends StatefulWidget {
  const _AuthGate();

  @override
  State<_AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<_AuthGate> {
  StreamSubscription<AuthState>? _subscription;
  bool _passwordRecovery = false;

  @override
  void initState() {
    super.initState();
    _subscription = Supabase.instance.client.auth.onAuthStateChange.listen((state) {
      if (state.event == AuthChangeEvent.passwordRecovery) {
        if (mounted) setState(() => _passwordRecovery = true);
      } else if (state.event == AuthChangeEvent.signedOut) {
        if (mounted) setState(() => _passwordRecovery = false);
      }
    });
  }

  @override
  void dispose() {
    _subscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_passwordRecovery) return const ResetPasswordScreen();
    final auth = Supabase.instance.client.auth;
    return StreamBuilder<AuthState>(
      stream: auth.onAuthStateChange,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting &&
            auth.currentSession == null) {
          return const _BrandLoadingScreen();
        }
        final session = snapshot.data?.session ?? auth.currentSession;
        return session == null ? const AuthScreen() : const HomeScreen();
      },
    );
  }
}

class _ConfigurationRequiredScreen extends StatelessWidget {
  const _ConfigurationRequiredScreen();

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Padding(
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const ElooGoBrandMark(size: 68, animate: true),
                    const SizedBox(height: 28),
                    Text('Configuration requise',
                      style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 12),
                    const Text(
                      'Configurez SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY '
                      'avec --dart-define pour connecter l’application à ElooGo.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      );
}

class _BrandLoadingScreen extends StatelessWidget {
  const _BrandLoadingScreen();

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Container(
          width: double.infinity,
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFFFFF8FB), Color(0xFFF8F7FA), Color(0xFFF1F0F5)],
            ),
          ),
          child: SafeArea(
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const ElooGoBrandMark(size: 78, animate: true),
                  const SizedBox(height: 20),
                  RichText(
                    text: const TextSpan(
                      style: TextStyle(
                        color: AppTheme.ink,
                        fontSize: 29,
                        fontWeight: FontWeight.w900,
                        letterSpacing: -1.1,
                      ),
                      children: [
                        TextSpan(text: 'Eloo'),
                        TextSpan(
                          text: 'Go',
                          style: TextStyle(color: AppTheme.accent),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 9),
                  const Text(
                    'Votre activité, en mouvement.',
                    style: TextStyle(color: AppTheme.muted, fontSize: 14),
                  ),
                  const SizedBox(height: 28),
                  const SizedBox(
                    width: 23,
                    height: 23,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: AppTheme.accent,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
}
