import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useEffect } from "react";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { TermsGate } from "@/components/TermsGate";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadingScreen } from "@/components/LoadingScreen";
import { useNotifications } from "@/hooks/useNotifications";

import { color } from "@/constants/theme";
function NavigationGuard() {
  const { user, isLoading, token } = useAuth();
  useNotifications(token);
  const segments = useSegments();
  const router = useRouter();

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
        name="group-trip/[id]"
        options={{
          headerShown: true,
          headerTitle: "Event trip",
          headerStyle: { backgroundColor: color.surface },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
          headerBackButtonDisplayMode: "minimal",
          headerTintColor: color.ink,
        }}
      />
      <Stack.Screen
        name="operator"
        options={{
          headerShown: true,
          headerTitle: "Documents and fees",
          headerStyle: { backgroundColor: color.surface },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
          headerBackButtonDisplayMode: "minimal",
          headerTintColor: color.ink,
        }}
      />
      <Stack.Screen
        name="delivery/[id]"
        options={{
          headerShown: true,
          headerTitle: "Delivery",
          // Over the map (round 3).
          headerTransparent: true,
          headerStyle: { backgroundColor: "transparent" },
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
          <TermsGate app="driver" />
        </AuthProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
