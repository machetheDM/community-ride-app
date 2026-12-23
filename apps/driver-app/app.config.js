/**
 * Layers environment-dependent values over the static app.json.
 *
 * Expo reads app.json first and passes it in as `config`, so everything static
 * stays where it was and only the parts that must not be committed live here.
 *
 * The Maps SDK key is a *render* key and is genuinely public — it ships inside the
 * app binary by design, and the Maps SDK for Android/iOS SKU is free at unlimited
 * volume, so an extracted copy costs nothing. It is still read from the environment
 * rather than committed, because a key hardcoded in a public repo gets scraped and
 * cannot be rotated without a source change.
 *
 * It must be restricted in the Google Cloud console to the Maps SDK APIs only, and
 * to this app's package name / bundle ID. The billable APIs (Geocoding, Routes,
 * Places) use a separate server-side key that never leaves the API — see
 * apps/api/src/lib/maps.ts.
 */
/**
 * A build for a phone or the store must talk to a real API over HTTPS. The preview build's
 * address is a variable in the Expo project's "preview" environment, not in this public
 * repository; the production one is still a placeholder on the reserved .invalid domain
 * (docs/store-release.md). A build without a real address fails here instead of shipping an
 * app that reaches nothing. EAS sets EAS_BUILD_PROFILE during a build; Expo Go and the web
 * preview never set it.
 */
function checkApiUrl() {
  const profile = process.env.EAS_BUILD_PROFILE;
  const url = process.env.EXPO_PUBLIC_API_URL ?? "";
  if (profile !== "production" && profile !== "preview") return;
  if (!/^https:\/\//.test(url) || /\.invalid(\/|:|$)|REPLACE-WITH/.test(url)) {
    throw new Error(
      `EXPO_PUBLIC_API_URL is "${url}": a ${profile} build needs the deployed API's https address (docs/store-release.md).`
    );
  }
}

module.exports = ({ config }) => {
  checkApiUrl();
  return {
    ...config,
    android: {
      ...config.android,
      config: {
        ...config.android?.config,
        googleMaps: { apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY ?? "" },
      },
    },
    ios: {
      ...config.ios,
      config: {
        ...config.ios?.config,
        googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY ?? "",
      },
    },
    extra: {
      ...config.extra,
      apiUrl: process.env.EXPO_PUBLIC_API_URL ?? undefined,
    },
  };
};
