import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> with TickerProviderStateMixin {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  late final AnimationController _entrance = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 900),
  )..forward();

  bool _register = false;
  bool _busy = false;
  bool _googleBusy = false;
  bool _hidePassword = true;
  String? _message;

  @override
  void dispose() {
    _entrance.dispose();
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final auth = Supabase.instance.client.auth;
      if (_register) {
        final response = await auth.signUp(
          email: _email.text.trim(),
          password: _password.text,
          data: {'full_name': _name.text.trim()},
        );
        if (!mounted) return;
        if (response.session == null) {
          setState(() => _message =
              'Votre compte est créé. Consultez votre boîte mail pour confirmer votre adresse.');
        }
      } else {
        await auth.signInWithPassword(
          email: _email.text.trim(),
          password: _password.text,
        );
      }
    } on AuthException catch (error) {
      if (mounted) _showError(_friendlyAuthError(error.message));
    } catch (_) {
      if (mounted) {
        _showError('Connexion impossible. Vérifiez votre réseau puis réessayez.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _continueWithGoogle() async {
    if (_busy || _googleBusy) return;
    setState(() {
      _googleBusy = true;
      _message = null;
    });
    try {
      await Supabase.instance.client.auth.signInWithOAuth(
        OAuthProvider.google,
        redirectTo: 'app.eloogo://login-callback/',
      );
      // Supabase's auth listener in ElooGoApp handles the restored session.
      // The Android/iOS deep-link and Supabase allow-list must both be configured.
    } on AuthException catch (error) {
      if (mounted) _showError(_friendlyAuthError(error.message));
    } catch (_) {
      if (mounted) {
        _showError(
          'La connexion Google n’a pas abouti. Vérifiez la configuration OAuth et réessayez.',
        );
      }
    } finally {
      if (mounted) setState(() => _googleBusy = false);
    }
  }

  Future<void> _resetPassword() async {
    final email = _email.text.trim();
    if (!email.contains('@') || email.startsWith('@') || email.endsWith('@')) {
      _showError('Saisissez d’abord une adresse e-mail valide.');
      return;
    }
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      await Supabase.instance.client.auth.resetPasswordForEmail(
        email,
        redirectTo: 'app.eloogo://reset-password',
      );
      if (mounted) {
        setState(() => _message =
            'Si cette adresse est enregistrée, un lien de réinitialisation vous sera envoyé.');
      }
    } on AuthException catch (error) {
      if (mounted) _showError(_friendlyAuthError(error.message));
    } catch (_) {
      if (mounted) _showError('Impossible d’envoyer le lien pour le moment.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _friendlyAuthError(String source) {
    final value = source.toLowerCase();
    if (value.contains('invalid login credentials')) {
      return 'Adresse e-mail ou mot de passe incorrect.';
    }
    if (value.contains('email not confirmed')) {
      return 'Confirmez votre adresse e-mail avant de vous connecter.';
    }
    if (value.contains('network') || value.contains('socket')) {
      return 'Connexion réseau indisponible. Réessayez lorsque vous êtes connecté.';
    }
    if (value.contains('provider is not enabled') ||
        value.contains('unsupported provider')) {
      return 'La connexion Google n’est pas encore activée dans la configuration Supabase.';
    }
    return source;
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Row(
            children: [
              const Icon(Icons.info_outline_rounded, color: Colors.white),
              const SizedBox(width: 12),
              Expanded(child: Text(message)),
            ],
          ),
          behavior: SnackBarBehavior.floating,
          backgroundColor: const Color(0xFF242126),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          margin: const EdgeInsets.all(16),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isBusy = _busy || _googleBusy;
    return Scaffold(
      body: Stack(
        children: [
          const Positioned.fill(child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [Color(0xFFFFF8FB), Color(0xFFF8F8FA), Color(0xFFF1F0F5)],
              ),
            ),
          )),
          const Positioned(top: -100, right: -95, child: _GlowOrb(size: 270)),
          const Positioned(bottom: 80, left: -145, child: _GlowOrb(size: 260, second: true)),
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(22, 22, 22, 30),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 460),
                  child: FadeTransition(
                    opacity: CurvedAnimation(parent: _entrance, curve: Curves.easeOut),
                    child: SlideTransition(
                      position: Tween<Offset>(
                        begin: const Offset(0, .045),
                        end: Offset.zero,
                      ).animate(CurvedAnimation(
                        parent: _entrance,
                        curve: Curves.easeOutCubic,
                      )),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Center(
                            child: TweenAnimationBuilder<double>(
                              tween: Tween(begin: .82, end: 1),
                              duration: const Duration(milliseconds: 700),
                              curve: Curves.elasticOut,
                              builder: (context, scale, child) =>
                                  Transform.scale(scale: scale, child: child),
                              child: const _BrandMark(size: 74),
                            ),
                          ),
                          const SizedBox(height: 18),
                          Center(
                            child: RichText(
                              text: const TextSpan(
                                style: TextStyle(
                                  fontSize: 31,
                                  fontWeight: FontWeight.w900,
                                  letterSpacing: -1.3,
                                  color: AppTheme.ink,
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
                          ),
                          const SizedBox(height: 8),
                          Text(
                            _register
                                ? 'Le point de départ de votre activité.'
                                : 'Toute votre activité. Un seul espace.',
                            textAlign: TextAlign.center,
                            style: theme.textTheme.bodyLarge?.copyWith(
                              color: const Color(0xFF66636B),
                              height: 1.45,
                            ),
                          ),
                          const SizedBox(height: 22),
                          const _ValuePills(),
                          const SizedBox(height: 26),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(28),
                            child: BackdropFilter(
                              filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
                              child: Container(
                                padding: const EdgeInsets.fromLTRB(22, 24, 22, 20),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: .88),
                                  borderRadius: BorderRadius.circular(28),
                                  border: Border.all(color: Colors.white, width: 1.4),
                                  boxShadow: const [
                                    BoxShadow(
                                      color: Color(0x121A1420),
                                      blurRadius: 34,
                                      offset: Offset(0, 18),
                                    ),
                                  ],
                                ),
                                child: Form(
                                  key: _formKey,
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.stretch,
                                    children: [
                                      AnimatedSwitcher(
                                        duration: const Duration(milliseconds: 240),
                                        child: Column(
                                          key: ValueKey(_register),
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              _register ? 'Créer votre compte' : 'Ravi de vous revoir',
                                              style: theme.textTheme.headlineSmall?.copyWith(
                                                fontWeight: FontWeight.w800,
                                                letterSpacing: -.65,
                                                color: AppTheme.ink,
                                              ),
                                            ),
                                            const SizedBox(height: 5),
                                            Text(
                                              _register
                                                  ? 'Commencez en quelques instants.'
                                                  : 'Connectez-vous à votre univers professionnel.',
                                              style: theme.textTheme.bodyMedium?.copyWith(
                                                color: const Color(0xFF77737D),
                                                height: 1.4,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(height: 22),
                                      if (!_register) ...[
                                        _GoogleButton(
                                          busy: _googleBusy,
                                          disabled: isBusy,
                                          onPressed: _continueWithGoogle,
                                        ),
                                        const SizedBox(height: 19),
                                        const _OrDivider(),
                                        const SizedBox(height: 17),
                                      ],
                                      if (_register) ...[
                                        TextFormField(
                                          controller: _name,
                                          textCapitalization: TextCapitalization.words,
                                          textInputAction: TextInputAction.next,
                                          autofillHints: const [AutofillHints.name],
                                          decoration: const InputDecoration(
                                            labelText: 'Nom complet',
                                            prefixIcon: Icon(Icons.person_outline_rounded),
                                          ),
                                          validator: (v) => (v ?? '').trim().length < 2
                                              ? 'Entrez votre nom complet.'
                                              : null,
                                        ),
                                        const SizedBox(height: 13),
                                      ],
                                      TextFormField(
                                        controller: _email,
                                        keyboardType: TextInputType.emailAddress,
                                        textInputAction: TextInputAction.next,
                                        autofillHints: const [AutofillHints.email],
                                        autocorrect: false,
                                        decoration: const InputDecoration(
                                          labelText: 'Adresse e-mail',
                                          hintText: 'vous@entreprise.com',
                                          prefixIcon: Icon(Icons.alternate_email_rounded),
                                        ),
                                        validator: (v) {
                                          final value = (v ?? '').trim();
                                          return value.contains('@') &&
                                                  !value.startsWith('@') &&
                                                  !value.endsWith('@') &&
                                                  value.split('@').last.contains('.')
                                              ? null
                                              : 'Entrez une adresse e-mail valide.';
                                        },
                                      ),
                                      const SizedBox(height: 13),
                                      TextFormField(
                                        controller: _password,
                                        obscureText: _hidePassword,
                                        textInputAction: TextInputAction.done,
                                        autofillHints: _register
                                            ? const [AutofillHints.newPassword]
                                            : const [AutofillHints.password],
                                        onFieldSubmitted: (_) {
                                          if (!isBusy) _submit();
                                        },
                                        decoration: InputDecoration(
                                          labelText: 'Mot de passe',
                                          prefixIcon: const Icon(Icons.lock_outline_rounded),
                                          suffixIcon: IconButton(
                                            tooltip: _hidePassword
                                                ? 'Afficher le mot de passe'
                                                : 'Masquer le mot de passe',
                                            onPressed: () => setState(
                                              () => _hidePassword = !_hidePassword,
                                            ),
                                            icon: Icon(
                                              _hidePassword
                                                  ? Icons.visibility_outlined
                                                  : Icons.visibility_off_outlined,
                                            ),
                                          ),
                                        ),
                                        validator: (v) => (v ?? '').length < 8
                                            ? '8 caractères minimum.'
                                            : null,
                                      ),
                                      if (!_register)
                                        Align(
                                          alignment: Alignment.centerRight,
                                          child: TextButton(
                                            onPressed: isBusy ? null : _resetPassword,
                                            child: const Text('Mot de passe oublié ?'),
                                          ),
                                        )
                                      else
                                        const Padding(
                                          padding: EdgeInsets.only(top: 12),
                                          child: Text(
                                            'Un e-mail de confirmation peut être requis avant votre première connexion.',
                                            style: TextStyle(
                                              color: Color(0xFF77737D),
                                              fontSize: 12,
                                              height: 1.4,
                                            ),
                                          ),
                                        ),
                                      if (_message != null) ...[
                                        const SizedBox(height: 12),
                                        Container(
                                          padding: const EdgeInsets.all(13),
                                          decoration: BoxDecoration(
                                            color: const Color(0xFFEAF8F1),
                                            borderRadius: BorderRadius.circular(14),
                                            border: Border.all(color: const Color(0xFFC8ECDC)),
                                          ),
                                          child: Row(
                                            crossAxisAlignment: CrossAxisAlignment.start,
                                            children: [
                                              const Icon(Icons.check_circle_outline_rounded,
                                                  color: Color(0xFF16734E), size: 20),
                                              const SizedBox(width: 9),
                                              Expanded(
                                                child: Text(_message!,
                                                  style: const TextStyle(
                                                    color: Color(0xFF16734E),
                                                    height: 1.4,
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                      const SizedBox(height: 12),
                                      SizedBox(
                                        height: 54,
                                        child: FilledButton(
                                          onPressed: isBusy ? null : _submit,
                                          style: FilledButton.styleFrom(
                                            backgroundColor: AppTheme.ink,
                                            foregroundColor: Colors.white,
                                            shape: RoundedRectangleBorder(
                                              borderRadius: BorderRadius.circular(16),
                                            ),
                                          ),
                                          child: AnimatedSwitcher(
                                            duration: const Duration(milliseconds: 180),
                                            child: _busy
                                                ? const SizedBox(
                                                    key: ValueKey('loading'),
                                                    width: 21,
                                                    height: 21,
                                                    child: CircularProgressIndicator(
                                                      strokeWidth: 2.2,
                                                      color: Colors.white,
                                                    ),
                                                  )
                                                : Row(
                                                    key: ValueKey(_register),
                                                    mainAxisAlignment: MainAxisAlignment.center,
                                                    children: [
                                                      Text(
                                                        _register ? 'Créer mon compte' : 'Se connecter',
                                                        style: const TextStyle(
                                                          fontWeight: FontWeight.w700,
                                                          fontSize: 15,
                                                        ),
                                                      ),
                                                      const SizedBox(width: 9),
                                                      const Icon(Icons.arrow_forward_rounded, size: 19),
                                                    ],
                                                  ),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 12),
                                      Center(
                                        child: TextButton(
                                          onPressed: isBusy
                                              ? null
                                              : () => setState(() {
                                                    _register = !_register;
                                                    _message = null;
                                                  }),
                                          child: Text(
                                            _register
                                                ? 'J’ai déjà un compte · Se connecter'
                                                : 'Pas encore de compte ? Créer un compte',
                                            style: const TextStyle(fontWeight: FontWeight.w700),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 18),
                          const Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: [
                              Icon(Icons.verified_user_outlined,
                                  size: 15, color: Color(0xFF77737D)),
                              SizedBox(width: 7),
                              Text(
                                'Authentification sécurisée par ElooGo',
                                style: TextStyle(
                                  color: Color(0xFF77737D),
                                  fontSize: 12,
                                  letterSpacing: .05,
                                ),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _GoogleButton extends StatelessWidget {
  const _GoogleButton({
    required this.busy,
    required this.disabled,
    required this.onPressed,
  });

  final bool busy;
  final bool disabled;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => OutlinedButton(
        onPressed: disabled ? null : onPressed,
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(52),
          backgroundColor: Colors.white,
          foregroundColor: const Color(0xFF28252B),
          side: const BorderSide(color: Color(0xFFE7E3E9)),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            if (busy)
              const SizedBox(
                width: 19,
                height: 19,
                child: CircularProgressIndicator(strokeWidth: 2),
              )
            else
              const Text(
                'G',
                style: TextStyle(
                  fontSize: 21,
                  fontWeight: FontWeight.w900,
                  color: Color(0xFF4285F4),
                ),
              ),
            const SizedBox(width: 11),
            Text(busy ? 'Ouverture de Google…' : 'Continuer avec Google',
                style: const TextStyle(fontWeight: FontWeight.w700)),
          ],
        ),
      );
}

class _OrDivider extends StatelessWidget {
  const _OrDivider();

  @override
  Widget build(BuildContext context) => const Row(
        children: [
          Expanded(child: Divider(color: Color(0xFFE7E3E9))),
          Padding(
            padding: EdgeInsets.symmetric(horizontal: 12),
            child: Text('ou avec votre e-mail',
                style: TextStyle(color: Color(0xFF8B8790), fontSize: 12)),
          ),
          Expanded(child: Divider(color: Color(0xFFE7E3E9))),
        ],
      );
}

class _ValuePills extends StatelessWidget {
  const _ValuePills();

  @override
  Widget build(BuildContext context) => Wrap(
        alignment: WrapAlignment.center,
        spacing: 8,
        runSpacing: 8,
        children: const [
          _ValuePill(icon: Icons.dashboard_customize_rounded, label: 'Unifié'),
          _ValuePill(icon: Icons.shield_outlined, label: 'Sécurisé'),
          _ValuePill(icon: Icons.bolt_rounded, label: 'En mouvement'),
        ],
      );
}

class _ValuePill extends StatelessWidget {
  const _ValuePill({required this.icon, required this.label});
  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 8),
        decoration: BoxDecoration(
          color: Colors.white.withValues(alpha: .72),
          borderRadius: BorderRadius.circular(30),
          border: Border.all(color: const Color(0xFFE9E4EB)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: AppTheme.accent),
            const SizedBox(width: 6),
            Text(label, style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w700,
              color: Color(0xFF4E4A52),
            )),
          ],
        ),
      );
}

class _GlowOrb extends StatelessWidget {
  const _GlowOrb({required this.size, this.second = false});
  final double size;
  final bool second;

  @override
  Widget build(BuildContext context) => IgnorePointer(
        child: Container(
          width: size,
          height: size,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            gradient: RadialGradient(
              colors: second
                  ? const [Color(0x35F05B9B), Color(0x00F05B9B)]
                  : const [Color(0x30CBA6F7), Color(0x00CBA6F7)],
            ),
          ),
        ),
      );
}

class _BrandMark extends StatelessWidget {
  const _BrandMark({required this.size});
  final double size;

  @override
  Widget build(BuildContext context) => Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: AppTheme.ink,
          borderRadius: BorderRadius.circular(size * .29),
          boxShadow: const [
            BoxShadow(color: Color(0x26E94088), blurRadius: 28, offset: Offset(0, 12)),
          ],
        ),
        child: CustomPaint(
          painter: _OrbitMarkPainter(),
        ),
      );
}

class _OrbitMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.width * .075
      ..strokeCap = StrokeCap.round
      ..shader = const LinearGradient(
        colors: [Color(0xFFF47BB0), Color(0xFFFFFFFF), Color(0xFFE94088)],
      ).createShader(rect);
    final path = Path()
      ..moveTo(size.width * .20, size.height * .50)
      ..cubicTo(size.width * .20, size.height * .31, size.width * .36, size.height * .31,
          size.width * .43, size.height * .50)
      ..cubicTo(size.width * .50, size.height * .69, size.width * .64, size.height * .69,
          size.width * .75, size.height * .50)
      ..cubicTo(size.width * .84, size.height * .31, size.width * .68, size.height * .31,
          size.width * .59, size.height * .50)
      ..cubicTo(size.width * .50, size.height * .69, size.width * .34, size.height * .69,
          size.width * .25, size.height * .50);
    canvas.drawPath(path, paint);
    canvas.drawCircle(
      Offset(size.width * .72, size.height * .30),
      size.width * .055,
      Paint()..color = const Color(0xFFF05B9B),
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
