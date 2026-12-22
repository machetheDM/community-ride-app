import { useEffect, useRef } from "react";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { isRunningInExpoGo } from "expo";
import { useRouter } from "expo-router";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";

Notifications.setNotificationHandler({
  // expo-notifications 0.31 (SDK 53) split the deprecated `shouldShowAlert` into
  // the banner and the notification-centre list; both on keeps the old behaviour.
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export function useNotifications(token: string | null) {
  const router = useRouter();
  const notificationListener = useRef<Notifications.EventSubscription | null>(null);
  const responseListener = useRef<Notifications.EventSubscription | null>(null);

  // Whether someone is signed in, not which token: the token changes every fifteen
  // minutes (ADR 0010), and re-registering on each refresh would be wasted requests.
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

    notificationListener.current = Notifications.addNotificationReceivedListener(() => {});

    responseListener.current = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as Record<string, string>;
      if (data?.screen === "errand" && data.errandId) router.push({ pathname: "/errand/[id]", params: { id: data.errandId } });
      else if (data?.screen === "orders") router.push("/(tabs)/orders" as never);
      else if (data?.orderId) router.push("/(tabs)/orders" as never);
      else if (data?.rideId) router.push({ pathname: "/ride/[id]", params: { id: data.rideId } });
    });

    return () => {
      notificationListener.current?.remove();
      responseListener.current?.remove();
    };
  }, [signedIn]);
}

/**
 * The phone's Expo push token, or null when there is none to have.
 *
 * Never throws: a failure here must not reach the tester's screen. Expo Go has
 * no remote push on Android since SDK 53, so there it says so once and returns
 * null; the apps still work, polling for new work (docs/phone-testing.md). A
 * development or store build gets a token, given an EAS project id.
 *
 * It used to start with `if (!Constants.isDevice) return null`. `isDevice` is not
 * in expo-constants 58, so that was always undefined, and no phone ever registered.
 */
export async function registerForPushNotificationsAsync(): Promise<string | null> {
  if (isRunningInExpoGo()) {
    console.log("[notifications] Expo Go has no remote push; use a development build to test notifications");
    return null;
  }
  try {
    return await pushToken();
  } catch (error) {
    console.log("[notifications] no push token:", error instanceof Error ? error.message : String(error));
    return null;
  }
}

async function pushToken(): Promise<string | null> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
    });
  }

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== "granted") return null;

  const projectId =
    (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
  const tokenData = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  return tokenData.data;
}
