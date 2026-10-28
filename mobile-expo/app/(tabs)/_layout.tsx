import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { theme } from "@/theme";
export default function TabsLayout() {
 return <Tabs screenOptions={({route})=>({headerShown:false,tabBarActiveTintColor:theme.colors.primaryDark,tabBarInactiveTintColor:theme.colors.muted,tabBarStyle:{height:68,paddingTop:8,paddingBottom:9,borderTopColor:theme.colors.line,backgroundColor:theme.colors.surface},tabBarLabelStyle:{fontSize:10,fontWeight:"700"},tabBarIcon:({color,size})=>{const icons:Record<string,keyof typeof Ionicons.glyphMap>={index:"grid-outline",workspaces:"business-outline",notifications:"notifications-outline",profile:"person-circle-outline"};return <Ionicons name={icons[route.name]??"ellipse-outline"} size={size} color={color}/>;}})}>
 <Tabs.Screen name="index" options={{title:"Accueil"}}/><Tabs.Screen name="workspaces" options={{title:"Espaces"}}/><Tabs.Screen name="notifications" options={{title:"Alertes"}}/><Tabs.Screen name="profile" options={{title:"Profil"}}/>
 </Tabs>;
}