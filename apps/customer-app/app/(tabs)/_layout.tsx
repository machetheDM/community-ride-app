import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { color, shadow } from "@/constants/theme";
export default function TabLayout() {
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
          title: "Home",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "home" : "home-outline"} size={size - 2} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="stores"
        options={{
          title: "Stores",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "storefront" : "storefront-outline"} size={size - 2} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: "Events",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "ticket" : "ticket-outline"} size={size - 2} color={color as string} />
          ),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: "Orders",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? "bag-handle" : "bag-handle-outline"} size={size - 2} color={color as string} />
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
