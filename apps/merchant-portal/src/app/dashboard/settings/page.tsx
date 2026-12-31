import { Bike, DollarSign, MapPin, ToggleRight } from "lucide-react";
import { loadDistanceSteps } from "@ride/db/delivery-distance";
import { servicesOn, type Service } from "@ride/db/services";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { saveDistanceAction, switchServiceAction } from "@/lib/service-actions";
import { ActionForm } from "@/components/ActionForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

const SERVICE_ROWS: { service: Service; title: string; body: string }[] = [
  { service: "RIDES", title: "Rides", body: "Lets customers book a ride. Open it once you have approved drivers." },
  { service: "EVENT_TRIPS", title: "Event trips", body: "Lets customers see your events and ask for a seat. Trips already booked carry on when you close it, but the Events tab goes, so close it when none are waiting." },
];

export default async function SettingsPage() {
  // Platform pricing: ADMIN only.
  await requireAdmin();

  const [services, distance, pricingConfigs, deliveryZones] = await Promise.all([
    servicesOn(prisma),
    loadDistanceSteps(prisma),
    prisma.pricingConfig.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.deliveryZone.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8">
      <PageHeader
        title="Settings"
        subtitle="What customers can use, platform pricing and delivery zones"
      />

      <Card className="mb-6">
        <div className="flex items-center gap-2 mb-2">
          <div className="p-2 rounded-lg bg-brand-soft">
            <ToggleRight size={18} className="text-brand" />
          </div>
          <h2 className="text-sm font-semibold text-ink">What customers can use</h2>
        </div>
        <p className="text-sm text-muted mb-4">Store orders and deliveries are always on. A phone sees a change the next time the app is opened.</p>
        <div className="divide-y divide-line">
          {SERVICE_ROWS.map(({ service, title, body }) => (
            <div key={service} className="py-5 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-ink font-semibold flex items-center gap-2">
                  {title}
                  <Badge variant={services[service] ? "success" : "neutral"}>{services[service] ? "Open" : "Closed"}</Badge>
                </h3>
                <p className="text-muted text-sm mt-1 max-w-prose">{body}</p>
              </div>
              <ActionForm
                key={String(services[service])}
                action={switchServiceAction}
                hidden={{ service, to: services[service] ? "off" : "on" }}
                fields={[]}
                submitLabel={services[service] ? `Close ${title.toLowerCase()}` : `Open ${title.toLowerCase()}`}
                submitVariant="quiet"
              />
            </div>
          ))}
        </div>
      </Card>

      <Card className="mb-6">
        <div className="flex items-center gap-2 mb-2">
          <div className="p-2 rounded-lg bg-brand-soft">
            <Bike size={18} className="text-brand" />
          </div>
          <h2 className="text-sm font-semibold text-ink">Delivery distance</h2>
        </div>
        <p className="text-sm text-muted mb-4 max-w-prose">
          Added once to the delivery fee, not for each item. Measured in a straight line from the store, or from its complex. A
          complex with a shorter radius keeps it. Orders already placed keep their fee.
        </p>
        <ActionForm
          action={saveDistanceAction}
          submitLabel="Save distance"
          submitVariant="quiet"
          fields={[
            { name: "freeKm", label: "No extra up to (km)", required: true, defaultValue: String(distance.freeKm) },
            { name: "feePerKm", label: "Extra for each further km, or part of one (R)", required: true, defaultValue: distance.feePerKm },
            { name: "maxKm", label: "No delivery past (km)", required: true, defaultValue: String(distance.maxKm) },
          ]}
        />
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <div className="flex items-center gap-2 mb-6">
            <div className="p-2 rounded-lg bg-brand-soft">
              <DollarSign size={18} className="text-brand" />
            </div>
            <h2 className="text-sm font-semibold text-ink">Pricing Configurations</h2>
          </div>

          {pricingConfigs.length === 0 ? (
            <EmptyState title="No pricing configs" description="Add pricing configs to start calculating fares." />
          ) : (
            <div className="divide-y divide-line">
              {pricingConfigs.map((config) => (
                <div key={config.id} className="py-5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-ink font-semibold">{config.name}</h3>
                    <Badge variant={config.isActive ? "success" : "neutral"}>{config.isActive ? "Active" : "Inactive"}</Badge>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-sm">
                    {config.name !== "Delivery" && (
                      // A delivery is priced by its store or complex, the items and the distance above, never by these.
                      <>
                        <div>
                          <p className="text-muted text-xs mb-1">Base Fare</p>
                          <p className="text-ink font-medium">R {Number(config.baseFare).toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-muted text-xs mb-1">Per Km</p>
                          <p className="text-ink font-medium">R {Number(config.perKmRate).toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-muted text-xs mb-1">Per Min</p>
                          <p className="text-ink font-medium">R {Number(config.perMinuteRate).toFixed(2)}</p>
                        </div>
                        <div>
                          <p className="text-muted text-xs mb-1">Minimum</p>
                          <p className="text-ink font-medium">R {Number(config.minimumFare).toFixed(2)}</p>
                        </div>
                      </>
                    )}
                    <div className="col-span-2">
                      <p className="text-muted text-xs mb-1">Platform Fee</p>
                      <p className="text-ink font-medium">{config.platformFeePercent}%</p>
                    </div>
                    {config.name === "Delivery" && (
                      // The delivery fee by number of items (backlog R4): only this row's steps are read.
                      <div className="col-span-3">
                        <p className="text-muted text-xs mb-1">Delivery discount by items</p>
                        <p className="text-ink font-medium">
                          {config.itemDiscountTwoPercent}% off for 2 items, {config.itemDiscountStepPercent}% more for each further
                          item, up to {config.itemDiscountMaxPercent}%
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-center gap-2 mb-6">
            <div className="p-2 rounded-lg bg-info-soft">
              <MapPin size={18} className="text-info" />
            </div>
            <h2 className="text-sm font-semibold text-ink">Delivery Zones</h2>
          </div>

          {deliveryZones.length === 0 ? (
            <EmptyState title="No delivery zones" description="Add delivery zones to start serving addresses." />
          ) : (
            <div className="divide-y divide-line">
              {deliveryZones.map((zone) => (
                <div key={zone.id} className="py-5 first:pt-0 last:pb-0 flex items-center justify-between">
                  <div>
                    <h3 className="text-ink font-semibold">{zone.name}</h3>
                    {zone.description && <p className="text-muted text-xs mt-0.5">{zone.description}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-ink font-medium text-sm">R {Number(zone.feeAmount).toFixed(2)}</span>
                    <Badge variant={zone.isActive ? "success" : "neutral"}>{zone.isActive ? "Active" : "Inactive"}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
