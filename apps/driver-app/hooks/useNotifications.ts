import { useEffect, useRef } from "react";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { isRunningInExpoGo } from "expo";
import { useRouter } from "expo-router";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

/**
 * Registers the operator's phone for push and opens the right screen when one is
 * tapped. The API already pushes nearby riders a new delivery and drivers a new
 * ride (`apps/api/src/lib/notifications.ts`), but this app never registered a
 * token, so none of those reached anyone. The home screens still poll for work
 * every few seconds, which is how operators see jobs in Expo Go, where Android
 * has no remote push (docs/phone-testing.md).
 */
export function useNotifications(token: string | null) {
  const router = useRouter();
  const received = useRef<Notifications.EventSubscription | null>(null);
  const tapped = useRef<Notifications.EventSubscription | null>(null);
  const signedIn = token !== null;

  useEffect(() => {
    if (!signedIn) return;

    void registerForPushNotificationsAsync().then(async (pushToken) => {
      if (!pushToken) return;
      try {
        await authFetch(`${API_URL}/api/users/push-token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: pushToken }),
        });
      } catch {
        console.log("[notifications] failed to register push token");
      }
    });

    received.current = Notifications.addNotificationReceivedListener(() => {});
    // A delivery's screen opens by its order. A job still waiting has no screen: it is on Home.
    tapped.current = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, string>;
      if (data?.screen === "errand" && data.errandId) router.push({ pathname: "/shopper/[id]", params: { id: data.errandId } } as never);
      else if (data?.screen === "errands") router.push("/shopper" as never);
      else if (data?.screen === "delivery" && data.orderId) router.push({ pathname: "/delivery/[id]", params: { id: data.orderId } } as never);
      else if (data?.rideId && data.screen === "ride") router.push({ pathname: "/ride/[id]", params: { id: data.rideId } });
      else router.push("/(tabs)" as never);
    });

    return () => {
      received.current?.remove();
      tapped.current?.remove();
    };
  }, [signedIn]);
}

/** The same rules as the customer app's: never throws, and says so plainly in Expo Go. */
async function registerForPushNotificationsAsync(): Promise<string | null> {
  if (isRunningInExpoGo()) {
    console.log("[notifications] Expo Go has no remote push; use a development build to test notifications");
    return null;
  }
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "default",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
      });
    }
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== "granted") finalStatus = (await Notifications.requestPermissionsAsync()).status;
    if (finalStatus !== "granted") return null;
    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
    const tokenData = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    return tokenData.data;
  } catch (error) {
    console.log("[notifications] no push token:", error instanceof Error ? error.message : String(error));
    return null;
  }
}
