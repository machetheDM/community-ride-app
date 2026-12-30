import { SERVICE_CLOSED, servicesOn, type Service } from "@ride/db/services";
import { prisma } from "@/lib/prisma";
import { ConflictError } from "@/lib/errors";

/** Before a new ride or seat, and before any billed Maps call for one (ADR 0024). */
export async function requireService(service: Service): Promise<void> {
  if (!(await servicesOn(prisma))[service]) throw new ConflictError(SERVICE_CLOSED[service]);
}
