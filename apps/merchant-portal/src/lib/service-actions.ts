"use server";

import { revalidatePath } from "next/cache";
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
