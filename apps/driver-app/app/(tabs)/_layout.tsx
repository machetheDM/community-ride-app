import { Redirect, Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";

import { color, shadow } from "@/constants/theme";
export default function TabLayout() {
  // Event trips are for drivers; a scooter rider never sees the tab.
  const { user } = useAuth();
  const isDriver = user?.role === "DRIVER";
  // An Errand Agent shops; the trip and delivery tabs are not theirs (R9, ADR 0017).
  if (user?.role === "ERRAND_AGENT") return <Redirect href={"/shopper" as never} />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: color.canvas,
          // Lifted off the grey page by a shadow, not a rule (round 2).
          borderTopWidth: 0,
          ...shadow.raised,
          height: 64,
          paddingTop: 4,
          paddingBottom: 8,
        },
        tabBarActiveTintColor: color.ink,
        tabBarInactiveTintColor: color.subtle,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Dashboard",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "home" : "home-outline"} size={size - 2} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="trips"
        options={{
          title: "Events",
          href: isDriver ? undefined : null,
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "bus" : "bus-outline"} size={size - 2} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="earnings"
        options={{
          title: "Earnings",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "cash" : "cash-outline"} size={size - 2} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "time" : "time-outline"} size={size - 2} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "person" : "person-outline"} size={size - 2} color={color as string} />
          ),
        }}
      />
    </Tabs>
  );
}
