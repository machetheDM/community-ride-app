import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  FlatList,
} from "react-native";
import type { Address, LatLng, AutocompleteSuggestion } from "../types";
import type { MapsClient } from "../client";
import { newSessionToken } from "../client";

export interface AddressAutocompleteProps {
  client: MapsClient;
  placeholder?: string;
  value: string;
  onChangeText: (text: string) => void;
  /** Fires when the user picks a suggestion and it resolves to coordinates. */
  onSelect: (address: Address) => void;
  /** Biases results toward the rider's current position. */
  bias?: { center: LatLng; radiusMeters: number };
  testID?: string;
  /**
   * A row shown first whenever the field is focused, above any suggestions, such
   * as "Use my current location" on the pickup (R2).
   */
  topAction?: { label: string; hint?: string; onPress: () => void; testID?: string };
  /** What the red cross erases, for a screen reader: "Clear your destination". */
  clearLabel?: string;
  /** Called after the red cross empties the field, for what else hangs on it (a note, a price). */
  onClear?: () => void;
}

const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 3;

/**
 * Address input with Google Places autocomplete.
 *
 * Three things here are deliberate and worth not "simplifying" away:
 *
 * 1. **One session token per address entry.** Minted when typing starts and reused
 *    for every keystroke *and* the final resolve, then discarded. That is what puts
 *    the interaction on the Autocomplete Session SKU, which is free at unlimited
 *    volume, instead of Per Request.
 *
 * 2. **Debounce plus a minimum query length.** Fewer upstream calls, and a
 *    two-letter query returns noise anyway.
 *
 * 3. **In-flight requests are aborted.** Without this a slow response for "Soweto"
 *    can land after a fast one for "Sowet" and repopulate the list with stale
 *    suggestions.
 *
 * The red cross (the owner's request, 22 December 2026) is there only while the field holds
 * something. It empties the field and drops any answer still on its way, so a place that
 * resolves late cannot come back after it was erased.
 */
export function AddressAutocomplete({
  client,
  placeholder = "Enter an address",
  value,
  onChangeText,
  onSelect,
  bias,
  testID,
  topAction,
  clearLabel = "Clear this location",
  onClear,
}: AddressAutocompleteProps) {
  const [suggestions, setSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);

  const sessionToken = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Goes up whenever the field changes, so a place still resolving for older text is dropped.
  const entry = useRef(0);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const search = useCallback(
    (query: string) => {
      abortRef.current?.abort();

      if (query.trim().length < MIN_QUERY_LENGTH) {
        setSuggestions([]);
        setLoading(false);
        return;
      }

      if (!sessionToken.current) sessionToken.current = newSessionToken();

      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);

      client
        .autocomplete(query, sessionToken.current, bias, controller.signal)
        .then((results) => {
          if (controller.signal.aborted) return;
          setSuggestions(results);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          // A failed lookup must not block booking — the customer can still type a
          // full address and let the server geocode it.
          setSuggestions([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    },
    [client, bias]
  );

  const handleChange = useCallback(
    (text: string) => {
      // What is already there: a selection filling the field in, not a person typing.
      if (text === value) return;
      entry.current += 1;
      onChangeText(text);

      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => search(text), DEBOUNCE_MS);
    },
    [onChangeText, search, value]
  );

  const handleSelect = useCallback(
    async (suggestion: AutocompleteSuggestion) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();

      const mine = ++entry.current;
      onChangeText(suggestion.text);
      setSuggestions([]);
      // Chosen: the list closes, or its first row would cover the field below.
      setFocused(false);
      inputRef.current?.blur();
      setLoading(true);

      try {
        const token = sessionToken.current ?? newSessionToken();
        const address = await client.resolvePlace(suggestion.placeId, token);
        if (entry.current === mine) onSelect(address);
      } catch {
        // Leave the text in place; the server geocodes it at booking time.
      } finally {
        // The session ends whether or not resolution succeeded. Reusing it past
        // this point would bill the next entry against the same session.
        sessionToken.current = null;
        if (entry.current === mine) setLoading(false);
      }
    },
    [client, onChangeText, onSelect]
  );

  const clear = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    entry.current += 1;
    sessionToken.current = null;
    setSuggestions([]);
    setLoading(false);
    onChangeText("");
    onClear?.();
    inputRef.current?.focus();
  };

  const showList = focused && (suggestions.length > 0 || Boolean(topAction));

  return (
    <View style={styles.wrapper}>
      <View style={styles.inputRow}>
        <TextInput
          ref={inputRef}
          testID={testID}
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor="#8A8B87"
          value={value}
          onChangeText={handleChange}
          onFocus={() => setFocused(true)}
          // Delayed so a tap on a suggestion registers before the list unmounts.
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          autoCorrect={false}
          returnKeyType="search"
        />
        {loading ? <ActivityIndicator size="small" color="#0B6B4B" /> : null}
        {value.length > 0 ? (
          <TouchableOpacity
            testID={testID ? `${testID}-clear` : undefined}
            style={styles.clear}
            onPress={clear}
            accessibilityRole="button"
            accessibilityLabel={clearLabel}
          >
            <View style={styles.clearDisc}>
              <View style={[styles.clearBar, { transform: [{ rotate: "45deg" }] }]} />
              <View style={[styles.clearBar, { transform: [{ rotate: "-45deg" }] }]} />
            </View>
          </TouchableOpacity>
        ) : null}
      </View>

      {showList ? (
        <View style={styles.list}>
          {topAction ? (
            <TouchableOpacity
              testID={topAction.testID}
              style={[styles.row, styles.actionRow]}
              onPress={() => {
                setSuggestions([]);
                setFocused(false);
                topAction.onPress();
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              <Text style={styles.actionText} numberOfLines={1}>
                {topAction.label}
              </Text>
              {topAction.hint ? (
                <Text style={styles.secondaryText} numberOfLines={1}>
                  {topAction.hint}
                </Text>
              ) : null}
            </TouchableOpacity>
          ) : null}
          <FlatList
            data={suggestions}
            keyExtractor={(item) => item.placeId}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.row}
                onPress={() => handleSelect(item)}
                activeOpacity={0.7}
              >
                <Text style={styles.mainText} numberOfLines={1}>
                  {item.mainText}
                </Text>
                {item.secondaryText ? (
                  <Text style={styles.secondaryText} numberOfLines={1}>
                    {item.secondaryText}
                  </Text>
                ) : null}
              </TouchableOpacity>
            )}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { position: "relative", flex: 1 },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: { flex: 1, color: "#141414", fontSize: 15, paddingVertical: 2 },
  // 44 points to press, without making the field taller.
  clear: { width: 44, height: 44, marginVertical: -11, marginRight: -10, alignItems: "center", justifyContent: "center" },
  clearDisc: { width: 24, height: 24, borderRadius: 12, backgroundColor: "#FDECEA", alignItems: "center", justifyContent: "center" },
  clearBar: { position: "absolute", width: 12, height: 2.5, borderRadius: 2, backgroundColor: "#B42318" },
  list: {
    position: "absolute",
    top: 34,
    left: 0,
    right: 0,
    maxHeight: 220,
    backgroundColor: "#F4F4F1",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E4E3DE",
    zIndex: 20,
    elevation: 6,
  },
  row: { paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#FFFFFF" },
  mainText: { color: "#141414", fontSize: 14, fontWeight: "600" },
  actionRow: { minHeight: 48, justifyContent: "center" },
  actionText: { color: "#0B6B4B", fontSize: 14, fontWeight: "700" },
  secondaryText: { color: "#6E6F6C", fontSize: 12, marginTop: 2 },
});
