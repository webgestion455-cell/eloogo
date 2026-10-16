import 'package:flutter/material.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/eloogo_brand_mark.dart';

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key, required this.onComplete});

  final VoidCallback onComplete;

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen>
    with SingleTickerProviderStateMixin {
  final _controller = PageController();
  late final AnimationController _entrance = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 850),
  )..forward();

  int _page = 0;

  static const _slides = <_OnboardingSlide>[
    _OnboardingSlide(
      eyebrow: 'UNE PLATEFORME, VOS ACTIVITÉS',
      title: 'Votre activité,\ntoujours avec vous.',
      body:
          'Retrouvez les espaces professionnels auxquels vous avez accès et gardez l’essentiel à portée de main.',
      icon: Icons.dashboard_customize_rounded,
    ),
    _OnboardingSlide(
      eyebrow: 'VOTRE ÉQUIPE, ENSEMBLE',
      title: 'Vos espaces.\nVos collaborateurs.',
      body:
          'Passez d’un espace à l’autre selon votre rôle, avec des accès adaptés aux permissions de votre compte.',
      icon: Icons.groups_2_rounded,
    ),
    _OnboardingSlide(
      eyebrow: 'CONÇU POUR LA CONFIANCE',
      title: 'Simple à utiliser.\nProtégé par conception.',
      body:
          'Connectez-vous avec votre compte ElooGo. Vos données restent soumises aux autorisations du serveur.',
      icon: Icons.shield_moon_rounded,
    ),
  ];

  @override
  void dispose() {
    _controller.dispose();
    _entrance.dispose();
    super.dispose();
  }

  void _next() {
    if (_page == _slides.length - 1) {
      widget.onComplete();
      return;
    }
    _controller.nextPage(
      duration: const Duration(milliseconds: 420),
      curve: Curves.easeInOutCubic,
    );
  }

  @override
  Widget build(BuildContext context) {
    final slide = _slides[_page];
    return Scaffold(
      body: Stack(
        children: [
          const Positioned.fill(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    Color(0xFFFFF8FB),
                    Color(0xFFF8F7FA),
                    Color(0xFFF0EEF4),
                  ],
                ),
              ),
            ),
          ),
          Positioned(
            top: -100,
            right: -95,
            child: Container(
              width: 260,
              height: 260,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: AppTheme.accent.withValues(alpha: .07),
              ),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(24, 18, 24, 24),
              child: Column(
                children: [
                  Row(
                    children: [
                      const ElooGoBrandMark(size: 38),
                      const SizedBox(width: 11),
                      const Text(
                        'ElooGo',
                        style: TextStyle(
                          fontSize: 21,
                          fontWeight: FontWeight.w900,
                          letterSpacing: -.7,
                          color: AppTheme.ink,
                        ),
                      ),
                      const Spacer(),
                      TextButton(
                        onPressed: widget.onComplete,
                        child: const Text('Passer'),
                      ),
                    ],
                  ),
                  Expanded(
                    child: PageView.builder(
                      controller: _controller,
                      itemCount: _slides.length,
                      onPageChanged: (value) => setState(() => _page = value),
                      itemBuilder: (context, index) {
                        final item = _slides[index];
                        return AnimatedBuilder(
                          animation: _entrance,
                          builder: (context, child) => Opacity(
                            opacity: _entrance.value,
                            child: Transform.translate(
                              offset: Offset(0, 16 * (1 - _entrance.value)),
                              child: child,
                            ),
                          ),
                          child: _SlideContent(slide: item),
                        );
                      },
                    ),
                  ),
                  Row(
                    children: [
                      for (var i = 0; i < _slides.length; i++) ...[
                        AnimatedContainer(
                          duration: const Duration(milliseconds: 250),
                          width: i == _page ? 26 : 7,
                          height: 7,
                          margin: const EdgeInsets.only(right: 6),
                          decoration: BoxDecoration(
                            color: i == _page
                                ? AppTheme.accent
                                : AppTheme.border,
                            borderRadius: BorderRadius.circular(99),
                          ),
                        ),
                      ],
                      const Spacer(),
                      Text(
                        '${_page + 1} / ${_slides.length}',
                        style: const TextStyle(
                          color: AppTheme.muted,
                          fontWeight: FontWeight.w700,
                          fontSize: 12,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: _next,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Text(
                          _page == _slides.length - 1
                              ? 'Commencer avec ElooGo'
                              : 'Continuer',
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Un seul compte pour les espaces qui vous sont autorisés.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: AppTheme.muted, fontSize: 11),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SlideContent extends StatelessWidget {
  const _SlideContent({required this.slide});
  final _OnboardingSlide slide;

  @override
  Widget build(BuildContext context) => Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 76,
            height: 76,
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [AppTheme.ink, Color(0xFF39323D)],
              ),
              borderRadius: BorderRadius.circular(25),
              boxShadow: [
                BoxShadow(
                  color: AppTheme.ink.withValues(alpha: .12),
                  blurRadius: 26,
                  offset: const Offset(0, 12),
                ),
              ],
            ),
            child: Icon(slide.icon, color: Colors.white, size: 35),
          ),
          const SizedBox(height: 38),
          Text(
            slide.eyebrow,
            style: const TextStyle(
              color: AppTheme.accent,
              fontSize: 11,
              fontWeight: FontWeight.w900,
              letterSpacing: 1.25,
            ),
          ),
          const SizedBox(height: 15),
          Text(
            slide.title,
            style: Theme.of(context).textTheme.headlineLarge?.copyWith(
                  color: AppTheme.ink,
                  fontSize: 38,
                  height: 1.08,
                  letterSpacing: -1.4,
                  fontWeight: FontWeight.w900,
                ),
          ),
          const SizedBox(height: 19),
          Text(
            slide.body,
            style: Theme.of(context).textTheme.bodyLarge?.copyWith(
                  color: AppTheme.muted,
                  height: 1.65,
                  fontSize: 15,
                ),
          ),
          const SizedBox(height: 30),
          const Row(
            children: [
              Icon(Icons.check_circle_rounded,
                  color: AppTheme.accent, size: 18),
              SizedBox(width: 9),
              Expanded(
                child: Text(
                  'Une expérience native pensée pour le mobile.',
                  style: TextStyle(
                    color: AppTheme.ink,
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ],
          ),
        ],
      );
}

class _OnboardingSlide {
  const _OnboardingSlide({
    required this.eyebrow,
    required this.title,
    required this.body,
    required this.icon,
  });

  final String eyebrow;
  final String title;
  final String body;
  final IconData icon;
}
