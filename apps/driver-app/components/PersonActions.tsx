import React, { useState } from "react";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { blockWarning, type JobKind, type PersonOnJob, type ReportAbout } from "@/lib/reports";
import { Alert, ListGroup, ListRow } from "@/components/ui";

/**
 * Report and Block, for the other person on a job (ADR 0021): two separate rows, each saying what
 * it does. Neither does the other. A shop can be reported, not blocked. The same file is in both
 * apps.
 */
export function PersonActions({ job, id, person, about, name, blocked, onBlocked }: {
  job: JobKind;
  id: string;
  /** Not needed for a ride, which has one other person. */
  person?: PersonOnJob;
  about: ReportAbout;
  /** "Sipho", "the pharmacy". Used inside a sentence. */
  name: string;
  /** Already blocked by this person: only Report is left. */
  blocked?: boolean;
  onBlocked?: () => void;
}) {
  const router = useRouter();
  const { token } = useAuth();
  const canBlock = about !== "STORE" && !blocked;
  const [busy, setBusy] = useState(false);

  const block = async () => {
    if (busy) return;
    setBusy(true);
    const res = await api(token, "/api/blocks", { method: "POST", body: { job: job.toUpperCase(), id, ...(person ? { about: person } : {}) } });
    setBusy(false);
    if (!res.ok) return Alert.alert("Not blocked", res.error ?? "Try again.");
    Alert.alert("Blocked", `You can unblock ${name} in Profile, under Blocked people. If something was wrong, report it too: a block tells our team nothing.`);
    onBlocked?.();
  };

  return (
    <ListGroup style={{ marginHorizontal: 0 }}>
      <ListRow
        icon="flag-outline"
        title={`Report ${name}`}
        subtitle="Our team reads it. They are not told it was you"
        onPress={() => router.push({ pathname: "/report", params: { kind: job, id, of: about, person: person ?? "", about: name } } as never)}
        last={!canBlock}
        testID={`report-${about.toLowerCase()}`}
      />
      {!canBlock ? null : (
        <ListRow
          icon="ban-outline"
          title={`Block ${name}`}
          subtitle="No more jobs together, messages or calls"
          onPress={() =>
            Alert.alert(`Block ${name}?`, blockWarning(about), [
              { text: "Go back", style: "cancel" },
              { text: "Block", style: "destructive", onPress: () => void block() },
            ])
          }
          destructive
          last
          testID={`block-${about.toLowerCase()}`}
        />
      )}
    </ListGroup>
  );
}
