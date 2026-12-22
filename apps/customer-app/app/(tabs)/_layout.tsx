import { Tabs } from "expo-router";
import { TabBar } from "@/components/TabBar";
import { useReduceMotion } from "@/components/ui";
import { easeOut } from "@/components/ui/Motion";
import { color, motion } from "@/constants/theme";

/** The page moves the way the tab bar's stop moves; under reduce motion it is simply there. */
export default function TabLayout() {
  const reduce = useReduceMotion();
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: reduce ? "none" : "shift",
        transitionSpec: { animation: "timing", config: { duration: motion.base, easing: easeOut } },
        sceneStyle: { backgroundColor: color.surface },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="stores" options={{ title: "Stores" }} />
      <Tabs.Screen name="events" options={{ title: "Events" }} />
      <Tabs.Screen name="orders" options={{ title: "Orders" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}
