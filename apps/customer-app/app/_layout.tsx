import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { useCallback, useEffect, useState } from "react";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { BasketProvider } from "@/context/BasketContext";
import { ServicesProvider } from "@/context/ServicesContext";
import { SplashGoneProvider } from "@/context/SplashContext";
import { useNotifications } from "@/hooks/useNotifications";
import { TermsGate } from "@/components/TermsGate";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Splash } from "@/components/brand/Splash";
import { FONT_FILES } from "@/constants/fonts";
import { color } from "@/constants/theme";

// The phone's own splash (the whole K, still) stays until ours is drawn over it.
SplashScreen.preventAutoHideAsync().catch(() => {});
// Android fades that picture out over ours; its usual 400 ms hid the start of the opening.
SplashScreen.setOptions({ duration: 120, fade: true });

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

  return null;
}

/**
 * The splash over the first screen (components/brand/Splash.tsx). It plays once the session is known,
 * the headline font is there and the right screen is underneath; if any of them fails it still
 * plays and lifts, because each of them always settles. The first screen's own entrance waits for the lift.
 */
function Start({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const segments = useSegments();
  const [fontReady, fontFailed] = useFonts(FONT_FILES);
  const [done, setDone] = useState(false);
  const inAuth = segments[0] === "(auth)";
  const ready = !isLoading && (fontReady || Boolean(fontFailed)) && (user ? !inAuth : inAuth);
  // Once ready it stays so: a sign-in that changes under the splash must not stop it half way.
  const [wasReady, setWasReady] = useState(false);
  useEffect(() => { if (ready) setWasReady(true); }, [ready]);
  const [lifting, setLifting] = useState(false);
  const hideNative = useCallback(() => { SplashScreen.hideAsync().catch(() => {}); }, []);
  const at = segments as readonly string[];
  const to = inAuth ? "welcome" : at[0] === "(tabs)" && (at[1] ?? "index") === "index" ? "home" : "other";
  return (
    <SplashGoneProvider gone={lifting}>
      {children}
      {done ? null : <Splash ready={wasReady} to={to} onShown={hideNative} onLift={() => setLifting(true)} onDone={() => setDone(true)} />}
    </SplashGoneProvider>
  );
}

function AppStack() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
      <Stack.Screen name="(auth)" options={{ animation: "fade" }} />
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
      {/* The store has its own shop front instead of a bar (22 December 2026). */}
      <Stack.Screen name="store/[id]" />
      {/* Over the screen it was opened from, which stays in view while the card grows into it. */}
      <Stack.Screen name="product/[id]" options={{ presentation: "transparentModal", animation: "none", gestureEnabled: false }} />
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
        <ServicesProvider>
        <AuthProvider>
          <BasketProvider>
            <Start>
              <NavigationGuard />
              <StatusBar style="dark" />
              <AppStack />
              <TermsGate app="customer" />
            </Start>
          </BasketProvider>
        </AuthProvider>
        </ServicesProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
