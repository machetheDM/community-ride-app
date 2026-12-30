import { Tabs } from "expo-router";
import { TabBar } from "@/components/TabBar";
import { useServices } from "@/context/ServicesContext";
import { useReduceMotion } from "@/components/ui";
import { easeOut } from "@/components/ui/Motion";
import { color, motion } from "@/constants/theme";

/** How far a page comes in from, towards the side its tab is on. The library's own 50 was hard to notice. */
const SHIFT = 96;
/**
 * The new page is put on the screen first and moves after. Android counts a movement's time from its
 * first frame, so one that starts before that work has run out by the time a slow phone draws again.
 */
const BUILD = 48;

/** The page moves the way the tab bar's stop moves; under reduce motion it is simply there. */
export default function TabLayout() {
  const reduce = useReduceMotion();
  const { eventTrips } = useServices();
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
      <Tabs.Screen name="stores" options={{ title: "Stores" }} />
      <Tabs.Protected guard={eventTrips}>
        <Tabs.Screen name="events" options={{ title: "Events" }} />
      </Tabs.Protected>
      <Tabs.Screen name="orders" options={{ title: "Orders" }} />
      <Tabs.Screen name="profile" options={{ title: "Profile" }} />
    </Tabs>
  );
}
