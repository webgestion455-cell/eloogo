#!/usr/bin/env python3
"""Apply ElooGo deep-link and network settings to generated Flutter platforms."""
from pathlib import Path

ANDROID_MANIFEST = Path("android/app/src/main/AndroidManifest.xml")
IOS_PLIST = Path("ios/Runner/Info.plist")
SCHEME = "app.eloogo"


def configure_android() -> None:
    if not ANDROID_MANIFEST.exists():
        raise SystemExit(f"Android manifest not found: {ANDROID_MANIFEST}")
    source = ANDROID_MANIFEST.read_text(encoding="utf-8")

    if "android.permission.INTERNET" not in source:
        permission = '    <uses-permission android:name="android.permission.INTERNET"/>\n'
        source = source.replace("<application", permission + "    <application", 1)

    source = source.replace('android:label="eloogo_mobile"', 'android:label="ElooGo"')
    source = source.replace('android:label="Flutter Demo"', 'android:label="ElooGo"')

    # Supabase OAuth and password recovery return to separate app routes.
    for host in ("login-callback", "reset-password"):
        marker = f'android:scheme="{SCHEME}" android:host="{host}"'
        if marker not in source:
            activity_end = source.find("</activity>")
            if activity_end < 0:
                raise SystemExit("No Android activity found; refusing to add an unverified deep link.")
            intent_filter = f'''        <intent-filter>
            <action android:name="android.intent.action.VIEW"/>
            <category android:name="android.intent.category.DEFAULT"/>
            <category android:name="android.intent.category.BROWSABLE"/>
            <data android:scheme="{SCHEME}" android:host="{host}"/>
        </intent-filter>
'''
            source = source[:activity_end] + intent_filter + source[activity_end:]

    ANDROID_MANIFEST.write_text(source, encoding="utf-8")


def configure_ios() -> None:
    if not IOS_PLIST.exists():
        raise SystemExit(f"iOS Info.plist not found: {IOS_PLIST}")
    source = IOS_PLIST.read_text(encoding="utf-8")
    if f"<string>{SCHEME}</string>" not in source:
        closing = source.rfind("</dict>")
        if closing < 0:
            raise SystemExit("Invalid iOS Info.plist; refusing to add an unverified URL scheme.")
        url_types = f'''    <key>CFBundleURLTypes</key>
    <array>
        <dict>
            <key>CFBundleURLSchemes</key>
            <array>
                <string>{SCHEME}</string>
            </array>
        </dict>
    </array>
'''
        source = source[:closing] + url_types + source[closing:]
    IOS_PLIST.write_text(source, encoding="utf-8")


if __name__ == "__main__":
    configure_android()
    configure_ios()
    print("ElooGo mobile platform settings configured.")
