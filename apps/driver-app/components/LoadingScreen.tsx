import { View, ActivityIndicator, Text } from "react-native";

import { color } from "@/constants/theme";
interface LoadingScreenProps {
  message?: string;
}

export function LoadingScreen({ message = "Loading..." }: LoadingScreenProps) {
  return (
    <View style={{ flex: 1, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator size="large" color={color.brand} />
      <Text style={{ marginTop: 16, color: color.muted, fontSize: 14 }}>{message}</Text>
    </View>
  );
}
