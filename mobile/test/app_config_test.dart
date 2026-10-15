import 'package:flutter_test/flutter_test.dart';
import 'package:eloogo_mobile/core/config/app_config.dart';

void main() {
  group('AppConfig', () {
    test('accepts HTTPS Supabase URL and a publishable key', () {
      const config = AppConfig(
        supabaseUrl: 'https://project.supabase.co',
        supabasePublishableKey: 'sb_publishable_test_key',
      );
      expect(config.isConfigured, isTrue);
    });

    test('rejects missing keys and non-HTTPS URLs', () {
      const missingKey = AppConfig(
        supabaseUrl: 'https://project.supabase.co',
        supabasePublishableKey: '',
      );
      const insecureUrl = AppConfig(
        supabaseUrl: 'http://project.supabase.co',
        supabasePublishableKey: 'sb_publishable_test_key',
      );
      expect(missingKey.isConfigured, isFalse);
      expect(insecureUrl.isConfigured, isFalse);
    });
  });
}
