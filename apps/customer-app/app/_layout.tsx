import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useEffect } from "react";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { useNotifications } from "@/hooks/useNotifications";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadingScreen } from "@/components/LoadingScreen";

import { color } from "@/constants/theme";
function NavigationGuard() {
  const { user, token, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  useNotifications(token);

  useEffect(() => {
    if (isLoading) return;
    const inAuth = segments[0] === "(auth)";
    if (!user && !inAuth) router.replace("/(auth)/login");
    if (user && inAuth) router.replace("/(tabs)");
  }, [user, isLoading, segments]);

  if (isLoading) return <LoadingScreen message="Starting up..." />;
  return null;
}

function AppStack() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      <Stack.Screen
        name="ride/[id]"
        options={{
          headerShown: true,
          headerTitle: "Your ride",
          // Over the map (round 3): the header floats, the map runs under it.
          headerTransparent: true,
          headerStyle: { backgroundColor: "transparent" },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
          headerBackButtonDisplayMode: "minimal",
          headerTintColor: color.ink,
        }}
      />
      <Stack.Screen
        name="store/[id]"
        options={{
          headerShown: true,
          headerTitle: "Store",
          headerStyle: { backgroundColor: color.surface },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
          headerBackButtonDisplayMode: "minimal",
          headerTintColor: color.ink,
        }}
      />
      <Stack.Screen
        name="order/[id]"
        options={{
          headerShown: true,
          headerTitle: "Your order",
          headerStyle: { backgroundColor: color.surface },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
          headerBackButtonDisplayMode: "minimal",
          headerTintColor: color.ink,
        }}
      />
      <Stack.Screen
        name="event/[slug]"
        options={{
          headerShown: true,
          headerTitle: "Event",
          headerStyle: { backgroundColor: color.surface },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
          headerBackButtonDisplayMode: "minimal",
          headerTintColor: color.ink,
        }}
      />
      <Stack.Screen
        name="trip/[id]"
        options={{
          headerShown: true,
          headerTitle: "Your trip",
          headerStyle: { backgroundColor: color.surface },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
          headerBackButtonDisplayMode: "minimal",
          headerTintColor: color.ink,
        }}
      />
      <Stack.Screen
        name="report"
        options={{
          headerShown: true,
          headerTitle: "Report a problem",
          headerStyle: { backgroundColor: color.surface },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
          headerBackButtonDisplayMode: "minimal",
          headerTintColor: color.ink,
        }}
      />
      <Stack.Screen name="ride/book" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <AuthProvider>
          <NavigationGuard />
          <StatusBar style="dark" />
          <AppStack />
        </AuthProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
