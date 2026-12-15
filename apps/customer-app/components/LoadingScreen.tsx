import { View, ActivityIndicator, Text } from "react-native";

interface LoadingScreenProps {
  message?: string;
}

export function LoadingScreen({ message = "Loading..." }: LoadingScreenProps) {
  return (
    <View style={{ flex: 1, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator size="large" color="#0B6B4B" />
      <Text style={{ marginTop: 16, color: "#6E6F6C", fontSize: 14 }}>{message}</Text>
    </View>
  );
}
