import { StyleSheet, Text, View } from "react-native";
import { theme } from "@/theme";

export function Brand({ subtitle = "L'espace professionnel, simplement." }: { subtitle?: string }) {
  return <View style={styles.wrap}>
    <View style={styles.mark}><Text style={styles.markText}>e</Text></View>
    <View><Text style={styles.name}>ElooGo</Text><Text style={styles.subtitle}>{subtitle}</Text></View>
  </View>;
}
const styles = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 12 },
  mark: { width: 48, height: 48, borderRadius: 16, backgroundColor: theme.colors.ink, alignItems: "center", justifyContent: "center" },
  markText: { color: theme.colors.primary, fontSize: 32, fontWeight: "900", lineHeight: 36 },
  name: { fontSize: 25, fontWeight: "800", color: theme.colors.ink, letterSpacing: -0.8 },
  subtitle: { fontSize: 12, color: theme.colors.muted, marginTop: 2 }
});
