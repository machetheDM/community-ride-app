import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import { useCallback, useEffect, useState } from "react";
import { AuthProvider, useAuth } from "@/context/AuthContext";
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
      {done ? null : <Splash ready={wasReady} to={to} tag="Driver" onShown={hideNative} onLift={() => setLifting(true)} onDone={() => setDone(true)} />}
    </SplashGoneProvider>
  );
}

const BAR = {
  headerShown: true,
  headerStyle: { backgroundColor: color.surface },
  headerShadowVisible: false,
  headerTitleStyle: { fontWeight: "700", fontSize: 17, color: color.ink },
  headerBackButtonDisplayMode: "minimal",
  headerTintColor: color.ink,
} as const;

function AppStack() {
  return (
    // A ride and a delivery have no bar: their own back button stands over the map.
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
      <Stack.Screen name="(auth)" options={{ animation: "fade" }} />
      <Stack.Screen name="group-trip/[id]" options={{ ...BAR, headerTitle: "Event trip" }} />
      <Stack.Screen name="operator" options={{ ...BAR, headerTitle: "Documents and fees" }} />
      <Stack.Screen name="report" options={{ ...BAR, headerTitle: "Report a problem" }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <ServicesProvider>
        <AuthProvider>
          <Start>
            <NavigationGuard />
            <StatusBar style="dark" />
            <AppStack />
            <TermsGate app="driver" />
          </Start>
        </AuthProvider>
        </ServicesProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
