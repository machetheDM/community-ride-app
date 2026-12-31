"use server";

import { revalidatePath } from "next/cache";
import { parseDistanceForm, saveDistanceSteps } from "@ride/db/delivery-distance";
import { isService, setService } from "@ride/db/services";
import { prisma } from "./prisma";
import { sessionWith } from "./session";
import { requestIp } from "./audit";
import type { FormState } from "./event-actions";

/** Opens or closes rides or event trips to customers (ADR 0024). `setService` writes the audit row. */
export async function switchServiceAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await sessionWith("services.switch");
  if (!session) return { error: "Not authenticated" };
  const service = form.get("service");
  const to = form.get("to");
  if (!isService(service) || (to !== "on" && to !== "off")) return { error: "Choose a service" };
  const ip = await requestIp();
  await prisma.$transaction((tx) => setService(tx, service, to === "on", { userId: session.userId, role: session.role, ip }));
  revalidatePath("/dashboard/settings");
  return { ok: true };
}

/** What a delivery costs past the first kilometres, and how far one goes. The old and new values are in the audit row. */
export async function saveDistanceAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await sessionWith("fees.configure");
  if (!session) return { error: "Not authenticated" };
  const text = (name: string) => String(form.get(name) ?? "");
  const parsed = parseDistanceForm({ freeKm: text("freeKm"), feePerKm: text("feePerKm"), maxKm: text("maxKm") });
  if (!parsed.ok) return { errors: parsed.errors };
  const ip = await requestIp();
  await prisma.$transaction((tx) => saveDistanceSteps(tx, parsed.value, { userId: session.userId, role: session.role, ip }));
  revalidatePath("/dashboard/settings");
  return { ok: true };
}
