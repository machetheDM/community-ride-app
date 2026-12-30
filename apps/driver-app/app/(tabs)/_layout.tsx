import { Redirect, Tabs } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useServices } from "@/context/ServicesContext";
import { TabBar } from "@/components/TabBar";
import { useReduceMotion } from "@/components/ui";
import { easeOut } from "@/components/ui/Motion";
import { color, motion } from "@/constants/theme";

/** How far a page comes in from, and how long it waits to be drawn first: the customer app's own (its _layout says why). */
const SHIFT = 96;
const BUILD = 48;

/** The page moves the way the tab bar's stop moves; under reduce motion it is simply there. */
export default function TabLayout() {
  const { user } = useAuth();
  const reduce = useReduceMotion();
  const { eventTrips } = useServices();
  // An Errand Agent shops; the trip and delivery tabs are not theirs (R9, ADR 0017).
  if (user?.role === "ERRAND_AGENT") return <Redirect href={"/shopper" as never} />;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        animation: reduce ? "none" : "shift",
        transitionSpec: { animation: "timing", config: { duration: motion.slow, delay: BUILD, easing: easeOut } },
        sceneStyleInterpolator: ({ current }) => ({
          sceneStyle: {
            opacity: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
            transform: [{ translateX: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [-SHIFT, 0, SHIFT] }) }],
          },
        }),
        sceneStyle: { backgroundColor: color.surface },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      {/* Event trips are for drivers; a scooter rider never has the tab, and nobody has it while they are off (ADR 0024). */}
      <Tabs.Protected guard={eventTrips && user?.role !== "RIDER"}>
        <Tabs.Screen name="trips" options={{ title: "Events" }} />
      </Tabs.Protected>
      <Tabs.Screen name="earnings" options={{ title: "Earnings" }} />
      <Tabs.Screen name="history" options={{ title: "History" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}
