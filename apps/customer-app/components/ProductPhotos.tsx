import React, { useEffect, useRef, useState } from "react";
import {
  FlatList, Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { API_URL } from "@/constants/api";
import { color, radius, size, space, type } from "@/constants/theme";

/**
 * A product's photos on the store screen (backlog R3). The API lists approved photos only,
 * first one first; each is fetched from /api/product-photos/[id], which checks its state
 * again, so nothing here decides what a customer may see.
 */
export interface ProductPhotoRef {
  id: string;
}

export function productPhotoUrl(photoId: string): string {
  return `${API_URL}/api/product-photos/${encodeURIComponent(photoId)}`;
}

/**
 * The first photo, or a plain placeholder when there is none. Pressing it opens the gallery
 * (only when there is a photo to show).
 */
export function ProductThumb({
  name,
  photos,
  onOpen,
  dimmed,
}: {
  name: string;
  photos: ProductPhotoRef[] | undefined;
  onOpen: () => void;
  dimmed?: boolean;
}) {
  const first = photos?.[0];
  const [failed, setFailed] = useState(false);

  if (!first || failed) {
    return (
      <View style={[styles.thumb, styles.placeholder, dimmed && styles.dimmed]} accessibilityLabel={`${name}: no photo yet`}>
        <Ionicons name="restaurant-outline" size={26} color={color.subtle} />
      </View>
    );
  }

  const count = photos!.length;
  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [styles.thumb, dimmed && styles.dimmed, pressed && { opacity: 0.85 }]}
      accessibilityRole="imagebutton"
      accessibilityLabel={`${name}: see ${count === 1 ? "the photo" : `all ${count} photos`}`}
      testID={`product-photo-${first.id}`}
    >
      <Image source={{ uri: productPhotoUrl(first.id) }} style={styles.thumbImage} resizeMode="cover" onError={() => setFailed(true)} />
      {count > 1 ? (
        <View style={styles.countBadge}>
          <Ionicons name="images-outline" size={11} color={color.onInk} />
          <Text style={styles.countText}>{count}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A full-screen gallery: swipe between photos, dots and "2 of 4" below, close top right. */
export function PhotoGallery({
  visible,
  title,
  photos,
  onClose,
}: {
  visible: boolean;
  title: string;
  photos: ProductPhotoRef[];
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const list = useRef<FlatList<ProductPhotoRef>>(null);

  useEffect(() => {
    if (visible) setIndex(0);
  }, [visible]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / Math.max(width, 1));
    if (next !== index && next >= 0 && next < photos.length) setIndex(next);
  };

  const goTo = (next: number) => {
    if (next < 0 || next >= photos.length) return;
    list.current?.scrollToIndex({ index: next, animated: true });
    setIndex(next);
  };

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} transparent={false} statusBarTranslucent>
      <SafeAreaView style={styles.galleryRoot} edges={["top", "bottom"]}>
        <View style={styles.galleryHeader}>
          <Text style={styles.galleryTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
          <Pressable onPress={onClose} style={styles.closeBtn} accessibilityRole="button" accessibilityLabel="Close the photos" testID="gallery-close">
            <Ionicons name="close" size={24} color={color.onInk} />
          </Pressable>
        </View>

        <FlatList
          ref={list}
          data={photos}
          keyExtractor={(p) => p.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          renderItem={({ item, index: i }) => (
            <View style={{ width, flex: 1, justifyContent: "center" }}>
              <Image
                source={{ uri: productPhotoUrl(item.id) }}
                style={{ width, height: Math.min(height * 0.62, width * 1.1) }}
                resizeMode="contain"
                accessibilityLabel={`${title}, photo ${i + 1} of ${photos.length}`}
              />
            </View>
          )}
        />

        <View style={styles.galleryFooter}>
          <Pressable
            onPress={() => goTo(index - 1)}
            disabled={index === 0}
            style={[styles.navBtn, index === 0 && styles.navOff]}
            accessibilityRole="button"
            accessibilityLabel="Previous photo"
          >
            <Ionicons name="chevron-back" size={22} color={color.onInk} />
          </Pressable>
          <View style={{ alignItems: "center", gap: space.sm }}>
            <View style={styles.dots}>
              {photos.map((p, i) => (
                <View key={p.id} style={[styles.dot, i === index && styles.dotOn]} />
              ))}
            </View>
            <Text style={styles.counter} accessibilityLiveRegion="polite">{index + 1} of {photos.length}</Text>
          </View>
          <Pressable
            onPress={() => goTo(index + 1)}
            disabled={index >= photos.length - 1}
            style={[styles.navBtn, index >= photos.length - 1 && styles.navOff]}
            accessibilityRole="button"
            accessibilityLabel="Next photo"
          >
            <Ionicons name="chevron-forward" size={22} color={color.onInk} />
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const THUMB = 76;

const styles = StyleSheet.create({
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.md, overflow: "hidden", backgroundColor: color.sunken },
  thumbImage: { width: "100%", height: "100%" },
  placeholder: { alignItems: "center", justifyContent: "center", backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  dimmed: { opacity: 0.5 },
  countBadge: {
    position: "absolute", right: space.xs, bottom: space.xs, flexDirection: "row", alignItems: "center", gap: 2,
    backgroundColor: color.scrim, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 2,
  },
  countText: { fontSize: 11, fontWeight: "700", color: color.onInk },
  galleryRoot: { flex: 1, backgroundColor: color.ink },
  galleryHeader: {
    flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm,
  },
  galleryTitle: { ...type.heading, color: color.onInk, flex: 1 },
  closeBtn: { width: size.touch, height: size.touch, borderRadius: size.touch / 2, alignItems: "center", justifyContent: "center" },
  galleryFooter: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: space.lg, paddingVertical: space.lg,
  },
  navBtn: { width: size.touch, height: size.touch, borderRadius: size.touch / 2, alignItems: "center", justifyContent: "center" },
  navOff: { opacity: 0.3 },
  dots: { flexDirection: "row", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.onInkMuted, opacity: 0.5 },
  dotOn: { opacity: 1, backgroundColor: color.onInk },
  counter: { ...type.caption, color: color.onInkMuted },
});
