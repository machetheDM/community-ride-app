import React, { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { color, radius, shadow, size, space, type } from "@/constants/theme";
import { Badge, Banner, Button, EmptyState, FadeIn, HelpAvatar, IconButton, ScreenHeader, SkeletonList } from "@/components/ui";

/**
 * The help chat (ADR 0013). It answers with a help article our team wrote and approved,
 * word for word, and says so; it never writes its own answer. When no article fits, or
 * the person asks for one, it offers to send the question to our team, and only sends
 * it when they press the button: a question is not kept unless they choose that. Their
 * questions and our team's replies are under "Your questions".
 *
 * The same screen is in both apps; the server picks the articles for the caller's role.
 */

interface Article {
  id: string;
  title: string;
  body: string;
}

type AskResult = { kind: "answer"; article: Article; confidence: number } | { kind: "handover"; reason: string };

interface Ticket {
  id: string;
  status: "OPEN" | "ANSWERED" | "CLOSED";
  createdAt: string;
  lastMessageAt: string;
  messages: { id: string; from: "you" | "team"; text: string; shownArticle: string | null; createdAt: string }[];
}

type Entry =
  | { id: number; kind: "you"; text: string }
  | { id: number; kind: "answer"; question: string; article: Article; settled?: "helped" | "person" }
  | { id: number; kind: "handover"; question: string; reason: string; articleId?: string; sent?: boolean };

/** An entry before it has its id: Omit over each member of the union, not over the union. */
type NewEntry = Entry extends infer E ? (E extends { id: number } ? Omit<E, "id"> : never) : never;

const HANDOVER_TEXT: Record<string, string> = {
  asked_for_person: "Of course. Send your question to our team and a person will reply here.",
  low_confidence: "I don't have an answer I'm sure of. Send it to our team and a person will reply here.",
  empty: "I didn't catch a question there. Try a few words, like \"How do I pay?\"",
  not_helped: "Sorry that didn't help. Send it to our team and a person will reply here.",
};

const STATUS: Record<Ticket["status"], { label: string; tone: "warn" | "brand" | "neutral" }> = {
  OPEN: { label: "With our team", tone: "warn" },
  ANSWERED: { label: "Answered", tone: "brand" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

/** "Thu 18 Dec, 14:05", in South African time. */
function when(iso: string): string {
  return new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

const SUGGESTIONS = ["What is your fee?", "Why am I paused?", "The customer's code is wrong"];

export default function HelpScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [tab, setTab] = useState<"ask" | "questions">("ask");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const nextId = useRef(1);
  const scroll = useRef<ScrollViewInstance>(null);

  const loadTickets = useCallback(async () => {
    const res = await api<Ticket[]>(token, "/api/support/tickets");
    if (res.ok && res.data) setTickets(res.data);
    else setTickets((t) => t ?? []);
  }, [token]);

  // On open, and each time "Your questions" is shown, so a reply from our team appears without a restart.
  useEffect(() => {
    void loadTickets();
  }, [tab, loadTickets]);

  const add = (entry: NewEntry) => setEntries((list) => [...list, { ...entry, id: nextId.current++ } as Entry]);

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || thinking) return;
    setDraft("");
    setError(null);
    add({ kind: "you", text: question });
    setThinking(true);
    const res = await api<AskResult>(token, "/api/support/ask", { method: "POST", body: { question } });
    setThinking(false);
    if (!res.ok || !res.data) {
      setError(res.error ?? "Try again.");
      return;
    }
    if (res.data.kind === "answer") add({ kind: "answer", question, article: res.data.article });
    else add({ kind: "handover", question, reason: res.data.reason });
  };

  const settle = (id: number, how: "helped" | "person") => {
    setEntries((list) => {
      const out = list.map((e) => (e.id === id && e.kind === "answer" ? { ...e, settled: how } : e));
      const answered = list.find((e) => e.id === id);
      if (how === "person" && answered?.kind === "answer") {
        out.push({ id: nextId.current++, kind: "handover", question: answered.question, reason: "not_helped", articleId: answered.article.id });
      }
      return out;
    });
  };

  const markSent = (id: number) => setEntries((list) => list.map((e) => (e.id === id && e.kind === "handover" ? { ...e, sent: true } : e)));

  const openTickets = tickets?.filter((t) => t.status !== "CLOSED").length ?? 0;

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <PageGround scene="homes" />
      <ScreenHeader title="Help" onBack={() => router.back()} />
      <View style={styles.tabs} accessibilityRole="tablist">
        {(["ask", "questions"] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => setTab(t)}
            style={[styles.tab, tab === t && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t }}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>
              {t === "ask" ? "Ask" : `Your questions${openTickets ? ` (${openTickets})` : ""}`}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === "ask" ? (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView
            ref={scroll}
            contentContainerStyle={styles.chat}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          >
            <View style={styles.hello}>
              <HelpAvatar size={72} thinking={thinking} />
              <Text style={[type.heading, { textAlign: "center" }]}>Hi, how can we help?</Text>
              <Text style={[type.body, styles.center]}>
                I answer with help articles our team wrote and checked, word for word. If none fits, I'll pass your question to a person.
              </Text>
              {entries.length === 0 && (
                <View style={styles.suggestions}>
                  {SUGGESTIONS.map((s) => (
                    <Pressable key={s} style={styles.chip} onPress={() => void ask(s)} accessibilityRole="button">
                      <Text style={styles.chipText}>{s}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            {entries.map((e) => (
              <FadeIn key={e.id}>
                {e.kind === "you" ? (
                  <View style={styles.mine}>
                    <Text style={styles.mineText}>{e.text}</Text>
                  </View>
                ) : e.kind === "answer" ? (
                  <AnswerCard entry={e} onSettle={(how) => settle(e.id, how)} />
                ) : (
                  <HandoverCard entry={e} token={token} onSent={() => { markSent(e.id); void loadTickets(); }} />
                )}
              </FadeIn>
            ))}

            {thinking && (
              <View style={styles.thinkingRow} accessibilityLiveRegion="polite">
                <HelpAvatar size={28} thinking />
                <Text style={type.caption}>Looking through our help articles…</Text>
              </View>
            )}
            {error && <Banner tone="danger" title="That did not send" body={error} />}
          </ScrollView>

          <View style={styles.inputBar}>
            <TextInput
              value={draft}
              onChangeText={(t) => setDraft(t.slice(0, 500))}
              placeholder="Type your question"
              placeholderTextColor={color.subtle}
              style={styles.input}
              onSubmitEditing={() => void ask(draft)}
              returnKeyType="send"
              maxLength={500}
              accessibilityLabel="Your question"
            />
            <IconButton icon="arrow-up" label="Ask" variant="ink" onPress={() => void ask(draft)} disabled={!draft.trim() || thinking} />
          </View>
        </KeyboardAvoidingView>
      ) : (
        <ScrollView
          contentContainerStyle={styles.chat}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={color.brand}
              onRefresh={async () => {
                setRefreshing(true);
                await loadTickets();
                setRefreshing(false);
              }}
            />
          }
        >
          {tickets === null ? (
            <SkeletonList rows={3} avatar={false} />
          ) : tickets.length === 0 ? (
            <EmptyState
              icon="chatbubbles-outline"
              title="No questions yet"
              body="When you send a question to our team, it shows here with their reply."
            />
          ) : (
            tickets.map((t) => <TicketCard key={t.id} ticket={t} token={token} onChanged={loadTickets} />)
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function AnswerCard({ entry, onSettle }: { entry: Extract<Entry, { kind: "answer" }>; onSettle: (how: "helped" | "person") => void }) {
  return (
    <View style={styles.botRow}>
      <HelpAvatar size={28} />
      <View style={styles.answer}>
        <Text style={type.overline}>From our help articles</Text>
        <Text style={[type.bodyStrong, { marginTop: space.xs }]}>{entry.article.title}</Text>
        <Text style={[type.body, { marginTop: space.xs }]}>{entry.article.body}</Text>
        {entry.settled === "helped" ? (
          <Text style={[type.caption, { marginTop: space.md }]}>Glad that helped.</Text>
        ) : entry.settled === "person" ? null : (
          <View style={styles.settleRow}>
            <Button title="That helps" variant="secondary" size="md" fullWidth={false} onPress={() => onSettle("helped")} />
            <Button title="Talk to a person" variant="outline" size="md" fullWidth={false} onPress={() => onSettle("person")} />
          </View>
        )}
      </View>
    </View>
  );
}

function HandoverCard({
  entry,
  token,
  onSent,
}: {
  entry: Extract<Entry, { kind: "handover" }>;
  token: string | null;
  onSent: () => void;
}) {
  const [message, setMessage] = useState(entry.question);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canSend = entry.reason !== "empty";

  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api<Ticket>(token, "/api/support/tickets", {
      method: "POST",
      body: { message: message.trim(), ...(entry.articleId ? { articleId: entry.articleId } : {}) },
    });
    setBusy(false);
    if (res.ok) onSent();
    else setError(res.error ?? "Try again.");
  };

  return (
    <View style={styles.botRow}>
      <HelpAvatar size={28} />
      <View style={styles.answer}>
        <Text style={type.body}>{HANDOVER_TEXT[entry.reason] ?? HANDOVER_TEXT.low_confidence}</Text>
        {entry.sent ? (
          <Text style={[type.bodyStrong, { marginTop: space.md, color: color.brand }]}>Sent. Our team's reply will show under Your questions.</Text>
        ) : canSend ? (
          <>
            <TextInput
              value={message}
              onChangeText={(t) => setMessage(t.slice(0, 1000))}
              multiline
              maxLength={1000}
              style={[styles.input, styles.message]}
              accessibilityLabel="Your message to our team"
            />
            <Text style={[type.caption, { marginTop: space.xs }]}>
              A person on our team reads this. Leave out your ID number and bank details.
            </Text>
            {error && <Text style={[type.caption, { color: color.danger, marginTop: space.xs }]}>{error}</Text>}
            <Button
              title="Send to our team"
              size="md"
              fullWidth={false}
              loading={busy}
              disabled={message.trim().length < 2}
              onPress={() => void send()}
              style={{ marginTop: space.md }}
            />
          </>
        ) : null}
      </View>
    </View>
  );
}

function TicketCard({ ticket, token, onChanged }: { ticket: Ticket; token: string | null; onChanged: () => Promise<void> }) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = STATUS[ticket.status];

  const send = async () => {
    setBusy(true);
    setError(null);
    const res = await api<Ticket>(token, `/api/support/tickets/${ticket.id}/messages`, { method: "POST", body: { message: reply.trim() } });
    setBusy(false);
    if (res.ok) {
      setReply("");
      await onChanged();
    } else setError(res.error ?? "Try again.");
  };

  return (
    <View style={styles.ticket}>
      <View style={styles.ticketHead}>
        <Text style={type.caption}>Asked {when(ticket.createdAt)}</Text>
        <Badge label={s.label} tone={s.tone} />
      </View>
      {ticket.messages.map((m) => (
        <View key={m.id} style={m.from === "team" ? styles.teamMsg : styles.youMsg}>
          <Text style={type.overline}>{m.from === "team" ? "Our team" : "You"}</Text>
          <Text style={[type.body, { marginTop: space.xxs }]}>{m.text}</Text>
        </View>
      ))}
      {ticket.status !== "CLOSED" && (
        <View style={{ marginTop: space.md }}>
          <TextInput
            value={reply}
            onChangeText={(t) => setReply(t.slice(0, 1000))}
            placeholder="Add a message"
            placeholderTextColor={color.subtle}
            multiline
            maxLength={1000}
            style={[styles.input, styles.message]}
            accessibilityLabel="Add a message to this question"
          />
          {error && <Text style={[type.caption, { color: color.danger, marginTop: space.xs }]}>{error}</Text>}
          <Button
            title="Send"
            size="md"
            fullWidth={false}
            variant="outline"
            loading={busy}
            disabled={reply.trim().length < 2}
            onPress={() => void send()}
            style={{ marginTop: space.sm }}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  center: { textAlign: "center", color: color.muted },
  tabs: { flexDirection: "row", marginHorizontal: space.xl, backgroundColor: color.sunken, borderRadius: radius.pill, padding: space.xs },
  tab: { flex: 1, minHeight: size.touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  tabOn: { backgroundColor: color.canvas, ...shadow.card },
  tabText: { ...type.label },
  tabTextOn: { color: color.ink },
  chat: { padding: space.xl, gap: space.lg, paddingBottom: space.xxl },
  hello: { alignItems: "center", gap: space.sm, paddingVertical: space.md },
  suggestions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space.sm, marginTop: space.sm },
  chip: {
    minHeight: size.touch, justifyContent: "center", paddingHorizontal: space.lg,
    borderRadius: radius.pill, borderWidth: 1, borderColor: color.lineStrong, backgroundColor: color.canvas,
  },
  chipText: { ...type.label, color: color.ink },
  mine: {
    alignSelf: "flex-end", maxWidth: "85%", backgroundColor: color.ink,
    borderRadius: radius.xl, borderBottomRightRadius: radius.sm, paddingHorizontal: space.lg, paddingVertical: space.md,
  },
  mineText: { ...type.body, color: color.onInk },
  botRow: { flexDirection: "row", alignItems: "flex-start", gap: space.xs },
  answer: {
    flex: 1, backgroundColor: color.canvas, borderRadius: radius.xl, borderTopLeftRadius: radius.sm, padding: space.lg, ...shadow.card,
  },
  settleRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.md },
  thinkingRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  inputBar: {
    flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm,
    backgroundColor: color.canvas, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, ...shadow.raised,
  },
  input: {
    flex: 1, minHeight: size.touch, borderRadius: radius.xl, borderWidth: 1, borderColor: color.lineStrong,
    paddingHorizontal: space.md, paddingVertical: space.sm, ...type.body, color: color.ink, backgroundColor: color.canvas,
  },
  message: { flex: 0, minHeight: 88, textAlignVertical: "top", marginTop: space.md },
  ticket: { backgroundColor: color.canvas, borderRadius: radius.xl, padding: space.lg, gap: space.sm, ...shadow.card },
  ticketHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  youMsg: { paddingLeft: space.md, borderLeftWidth: 2, borderLeftColor: color.line },
  teamMsg: { paddingLeft: space.md, borderLeftWidth: 2, borderLeftColor: color.brand },
});
