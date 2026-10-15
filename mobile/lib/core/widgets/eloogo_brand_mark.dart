import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Native vector rendition of ElooGo's interlocking-orbit logo from the web brand.
class ElooGoBrandMark extends StatelessWidget {
  const ElooGoBrandMark({super.key, this.size = 40, this.animate = false});
  final double size;
  final bool animate;

  @override
  Widget build(BuildContext context) {
    final mark = Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: AppTheme.ink,
        borderRadius: BorderRadius.circular(size * .29),
        boxShadow: [
          BoxShadow(
            color: AppTheme.accent.withValues(alpha: .14),
            blurRadius: size * .38,
            offset: Offset(0, size * .16),
          ),
        ],
      ),
      child: CustomPaint(painter: _OrbitMarkPainter()),
    );
    if (!animate) return mark;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: .78, end: 1),
      duration: const Duration(milliseconds: 760),
      curve: Curves.elasticOut,
      builder: (context, scale, child) => Transform.scale(scale: scale, child: child),
      child: mark,
    );
  }
}

class _OrbitMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.width * .075
      ..strokeCap = StrokeCap.round
      ..shader = const LinearGradient(
        colors: [Color(0xFFF47BB0), Color(0xFFFFFFFF), Color(0xFFE94088)],
      ).createShader(Offset.zero & size);
    final path = Path()
      ..moveTo(size.width * .20, size.height * .50)
      ..cubicTo(size.width * .20, size.height * .31, size.width * .36,
          size.height * .31, size.width * .43, size.height * .50)
      ..cubicTo(size.width * .50, size.height * .69, size.width * .64,
          size.height * .69, size.width * .75, size.height * .50)
      ..cubicTo(size.width * .84, size.height * .31, size.width * .68,
          size.height * .31, size.width * .59, size.height * .50)
      ..cubicTo(size.width * .50, size.height * .69, size.width * .34,
          size.height * .69, size.width * .25, size.height * .50);
    canvas.drawPath(path, paint);
    canvas.drawCircle(
      Offset(size.width * .72, size.height * .30),
      size.width * .055,
      Paint()..color = AppTheme.accent,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
