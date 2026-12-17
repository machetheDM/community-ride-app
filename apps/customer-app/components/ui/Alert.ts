import { Alert as NativeAlert, Platform, type AlertButton } from "react-native";

/**
 * React Native's Alert, except in a browser. React Native Web's `Alert.alert` does nothing,
 * so in the web preview every confirm step (sign out, cancel a ride, complete a delivery)
 * and every error message silently vanished (AGENTS.md, Footguns). On a phone this is the
 * native dialog, unchanged. In a browser it is the browser's own: `alert` for a message or
 * one button, `confirm` for a choice, where OK presses the last button that is not "cancel".
 */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]): void {
    if (Platform.OS !== "web") {
      NativeAlert.alert(title, message, buttons);
      return;
    }
    const text = message ? `${title}\n\n${message}` : title;
    const cancel = buttons?.find((b) => b.style === "cancel");
    const actions = (buttons ?? []).filter((b) => b.style !== "cancel");
    if (!buttons || buttons.length <= 1) {
      globalThis.alert?.(text);
      buttons?.[0]?.onPress?.();
      return;
    }
    const chosen = actions[actions.length - 1];
    if (globalThis.confirm?.(chosen?.text ? `${text}\n\nOK: ${chosen.text}` : text)) chosen?.onPress?.();
    else cancel?.onPress?.();
  },
};
