import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../../../core/theme/app_theme.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});
  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _register = false;
  bool _busy = false;
  bool _hidePassword = true;
  String? _message;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() { _busy = true; _message = null; });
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
              'Compte créé. Consultez votre boîte mail pour confirmer votre adresse.');
        }
      } else {
        await auth.signInWithPassword(
          email: _email.text.trim(), password: _password.text,
        );
      }
    } on AuthException catch (error) {
      if (mounted) { _showError(error.message); }
    } catch (_) {
      if (mounted) { _showError('Connexion impossible. Vérifiez le réseau et réessayez.'); }
    } finally {
      if (mounted) { setState(() => _busy = false); }
    }
  }

  Future<void> _resetPassword() async {
    final email = _email.text.trim();
    if (!email.contains('@')) {
      _showError('Saisissez d’abord une adresse e-mail valide.');
      return;
    }
    setState(() => _busy = true);
    try {
      await Supabase.instance.client.auth.resetPasswordForEmail(
        email,
        redirectTo: 'app.eloogo://reset-password',
      );
      if (mounted) {
        setState(() => _message =
            'Si cette adresse est enregistrée, un lien de réinitialisation sera envoyé.');
      }
    } on AuthException catch (error) {
      if (mounted) { _showError(error.message); }
    } catch (_) {
      if (mounted) { _showError('Impossible d’envoyer le lien pour le moment.'); }
    } finally {
      if (mounted) { setState(() => _busy = false); }
    }
  }

  void _showError(String message) => ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(content: Text(message), behavior: SnackBarBehavior.floating),
  );

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(child: Container(
                    width: 66, height: 66,
                    decoration: BoxDecoration(
                      gradient: const LinearGradient(
                        colors: [AppTheme.primary, AppTheme.accent],
                      ),
                      borderRadius: BorderRadius.circular(21),
                    ),
                    alignment: Alignment.center,
                    child: const Text('E', style: TextStyle(
                      color: Colors.white, fontSize: 36,
                      fontWeight: FontWeight.w900,
                    )),
                  )),
                  const SizedBox(height: 22),
                  Text('ElooGo', textAlign: TextAlign.center,
                    style: theme.textTheme.headlineMedium?.copyWith(
                      color: AppTheme.ink, fontWeight: FontWeight.w900,
                      letterSpacing: -0.8,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(_register
                    ? 'Créez votre compte professionnel'
                    : 'Votre activité, au même endroit.',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      color: Colors.blueGrey.shade600,
                    ),
                  ),
                  const SizedBox(height: 30),
                  Card(child: Padding(
                    padding: const EdgeInsets.all(22),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(_register ? 'Créer un compte' : 'Connexion',
                            style: theme.textTheme.titleLarge?.copyWith(
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 20),
                          if (_register) ...[
                            TextFormField(
                              controller: _name,
                              textCapitalization: TextCapitalization.words,
                              decoration: const InputDecoration(
                                labelText: 'Nom complet',
                                prefixIcon: Icon(Icons.person_outline),
                              ),
                              validator: (v) => (v ?? '').trim().length < 2
                                ? 'Entrez votre nom complet.' : null,
                            ),
                            const SizedBox(height: 14),
                          ],
                          TextFormField(
                            controller: _email,
                            keyboardType: TextInputType.emailAddress,
                            autofillHints: const [AutofillHints.email],
                            decoration: const InputDecoration(
                              labelText: 'Adresse e-mail',
                              prefixIcon: Icon(Icons.mail_outline),
                            ),
                            validator: (v) {
                              final value = (v ?? '').trim();
                              return value.contains('@') &&
                                !value.startsWith('@') && !value.endsWith('@')
                                ? null : 'Entrez une adresse e-mail valide.';
                            },
                          ),
                          const SizedBox(height: 14),
                          TextFormField(
                            controller: _password,
                            obscureText: _hidePassword,
                            autofillHints: _register
                              ? const [AutofillHints.newPassword]
                              : const [AutofillHints.password],
                            decoration: InputDecoration(
                              labelText: 'Mot de passe',
                              prefixIcon: const Icon(Icons.lock_outline),
                              suffixIcon: IconButton(
                                tooltip: _hidePassword
                                  ? 'Afficher le mot de passe'
                                  : 'Masquer le mot de passe',
                                onPressed: () => setState(
                                  () => _hidePassword = !_hidePassword,
                                ),
                                icon: Icon(_hidePassword
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined),
                              ),
                            ),
                            validator: (v) => (v ?? '').length < 8
                              ? '8 caractères minimum.' : null,
                          ),
                          if (!_register)
                            Align(
                              alignment: Alignment.centerRight,
                              child: TextButton(
                                onPressed: _busy ? null : _resetPassword,
                                child: const Text('Mot de passe oublié ?'),
                              ),
                            )
                          else
                            const Padding(
                              padding: EdgeInsets.only(top: 12),
                              child: Text(
                                'Un e-mail de confirmation peut être nécessaire avant la première connexion.',
                                style: TextStyle(color: Colors.blueGrey, fontSize: 12),
                              ),
                            ),
                          if (_message != null) ...[
                            const SizedBox(height: 12),
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: const Color(0xFFE8F8F3),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(_message!,
                                style: const TextStyle(color: Color(0xFF126B57)),
                              ),
                            ),
                          ],
                          const SizedBox(height: 8),
                          FilledButton(
                            onPressed: _busy ? null : _submit,
                            child: _busy
                              ? const SizedBox(width: 22, height: 22,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2, color: Colors.white,
                                  ),
                                )
                              : Text(_register ? 'Créer mon compte' : 'Se connecter'),
                          ),
                          const SizedBox(height: 12),
                          TextButton(
                            onPressed: _busy ? null : () => setState(() {
                              _register = !_register;
                              _message = null;
                            }),
                            child: Text(_register
                              ? 'J’ai déjà un compte — me connecter'
                              : 'Nouveau sur ElooGo ? Créer un compte'),
                          ),
                        ],
                      ),
                    ),
                  )),
                  const SizedBox(height: 18),
                  Text('Connexion sécurisée via Supabase Auth',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: Colors.blueGrey.shade500,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
