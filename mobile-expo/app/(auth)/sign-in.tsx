import { useState } from "react";
import { Link, useRouter } from "expo-router";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Brand } from "@/components/Brand";
import { Screen } from "@/components/Screen";
import { supabaseConfigured, supabase } from "@/lib/supabase";
import { theme } from "@/theme";

export default function SignInScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    setError("");
    if (!supabaseConfigured) { setError("La configuration Supabase manque. Renseignez les variables EXPO_PUBLIC_* dans .env."); return; }
    if (!email.trim() || !password) { setError("Saisissez votre adresse e-mail et votre mot de passe."); return; }
    setBusy(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) throw authError;
      router.replace("/(tabs)");
    } catch (e) { setError(e instanceof Error ? e.message : "Connexion impossible. Vérifiez votre réseau et réessayez."); }
    finally { setBusy(false); }
  }

  return <Screen><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.page}>
    <View style={styles.hero}><View style={styles.eyebrow}><View style={styles.dot}/><Text style={styles.eyebrowText}>VOTRE ESPACE DE TRAVAIL</Text></View><Brand subtitle="Tous vos espaces professionnels au même endroit."/><Text style={styles.headline}>Ravi de vous revoir.</Text><Text style={styles.lead}>Connectez-vous pour retrouver vos équipes, vos activités et vos notifications.</Text></View>
    <View style={styles.card}>
      <Text style={styles.title}>Connexion</Text>
      <Text style={styles.label}>Adresse e-mail</Text>
      <TextInput accessibilityLabel="Adresse e-mail" autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="vous@entreprise.com" placeholderTextColor="#A7A1AD" value={email} onChangeText={setEmail} style={styles.input}/>
      <Text style={styles.label}>Mot de passe</Text>
      <TextInput accessibilityLabel="Mot de passe" autoComplete="current-password" secureTextEntry placeholder="Votre mot de passe" placeholderTextColor="#A7A1AD" value={password} onChangeText={setPassword} style={styles.input} onSubmitEditing={submit}/>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={submit} style={({ pressed }) => [styles.button, pressed && styles.pressed, busy && styles.disabled]}>{busy ? <ActivityIndicator color="#fff"/> : <Text style={styles.buttonText}>Se connecter <Text>→</Text></Text>}</Pressable>
      <Pressable onPress={() => router.push("/(auth)/forgot-password")} style={styles.forgot}><Text style={styles.forgotText}>Mot de passe oublié ?</Text></Pressable>
    </View>
    <View style={styles.footer}><Text style={styles.footerText}>Nouveau sur ElooGo ? </Text><Link href="/(auth)/sign-up" style={styles.link}>Créer un compte</Link></View>
    <Text style={styles.legal}>Connexion sécurisée · Vos données restent protégées par les autorisations de votre espace.</Text>
  </KeyboardAvoidingView></Screen>;
}
const styles = StyleSheet.create({
 page:{flex:1,justifyContent:"center",gap:24}, hero:{gap:18,paddingTop:10}, eyebrow:{flexDirection:"row",alignItems:"center",gap:8},dot:{width:7,height:7,borderRadius:4,backgroundColor:theme.colors.primary},eyebrowText:{fontSize:10,fontWeight:"800",letterSpacing:1.6,color:theme.colors.muted},
 headline:{fontSize:31,fontWeight:"800",letterSpacing:-1.1,color:theme.colors.ink,marginTop:4},lead:{fontSize:15,lineHeight:23,color:theme.colors.muted,maxWidth:360},
 card:{backgroundColor:theme.colors.surface,borderRadius:24,padding:22,gap:10,borderWidth:1,borderColor:theme.colors.line},title:{fontSize:20,fontWeight:"800",color:theme.colors.ink,marginBottom:8},label:{fontSize:12,fontWeight:"700",color:theme.colors.ink,marginTop:4},input:{minHeight:52,borderWidth:1,borderColor:theme.colors.line,borderRadius:13,paddingHorizontal:14,color:theme.colors.ink,fontSize:15,backgroundColor:"#FCFBFD"},button:{minHeight:54,backgroundColor:theme.colors.primary,borderRadius:14,alignItems:"center",justifyContent:"center",marginTop:8},buttonText:{color:"#fff",fontSize:15,fontWeight:"800"},pressed:{opacity:.86,transform:[{scale:.99}]},disabled:{opacity:.6},error:{color:theme.colors.danger,fontSize:13,lineHeight:19,marginTop:3},forgot:{alignSelf:"center",paddingVertical:8},forgotText:{fontSize:13,fontWeight:"700",color:theme.colors.primaryDark},footer:{flexDirection:"row",justifyContent:"center",alignItems:"center"},footerText:{fontSize:13,color:theme.colors.muted},link:{fontSize:13,fontWeight:"800",color:theme.colors.primaryDark},legal:{textAlign:"center",fontSize:11,color:theme.colors.muted,lineHeight:17,paddingHorizontal:14}
});
