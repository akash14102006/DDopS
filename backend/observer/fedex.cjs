"use strict";
// Server only. Disabled at every startup. The operator must also opt in via the UI.
function createFedEx(env = process.env) {
  const enabledByAdmin = env.FEDEX_ENABLED === "true";
  const numbers = enabledByAdmin
    ? [
        ...new Set(
          (env.FEDEX_TRACKING_NUMBERS || "")
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
        ),
      ]
    : [];
  const ready = Boolean(
    enabledByAdmin &&
      env.FEDEX_CLIENT_ID &&
      env.FEDEX_CLIENT_SECRET &&
      numbers.length &&
      numbers.length <= 30 &&
      numbers.every((x) => /^[0-9]{8,30}$/.test(x)),
  );
  let enabled = false,
    token = "",
    until = 0,
    controller,
    last = 0;
  const state = () => ({
    ready,
    enabled,
    reason: !enabledByAdmin
      ? "Off by configuration"
      : !ready
        ? "Check production credentials and tracking numbers"
        : enabled
          ? "Enabled for manual reads"
          : "Ready, switched off",
  });
  function toggle(next) {
    if (next && !ready) return false;
    enabled = next === true;
    if (!enabled) {
      controller?.abort();
      token = "";
      until = 0;
    }
    return true;
  }
  async function read() {
    if (!enabled || !ready) return { status: 409, error: "Disabled" };
    if (controller || Date.now() - last < 60000)
      return { status: 429, error: "Wait one minute before checking again" };
    last = Date.now();
    controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(12000),
    ]);
    async function post(path, body, headers) {
      const r = await fetch("https://apis.fedex.com" + path, {
        method: "POST",
        body,
        headers,
        signal,
        redirect: "error",
      });
      if (r.status === 401) {
        token = "";
        until = 0;
      }
      if (!r.ok) throw new Error("Provider HTTP " + r.status);
      const data = await r.json();
      if (!enabled || signal.aborted || data.errors?.length)
        throw new Error("Unavailable");
      return data;
    }
    try {
      if (!token || Date.now() >= until) {
        const auth = await post(
          "/oauth/token",
          new URLSearchParams({
            grant_type: "client_credentials",
            client_id: env.FEDEX_CLIENT_ID,
            client_secret: env.FEDEX_CLIENT_SECRET,
          }),
          {},
        );
        if (!auth.access_token) throw new Error("Missing token");
        token = auth.access_token;
        until =
          Date.now() + Math.max(0, Number(auth.expires_in || 0) - 60) * 1000;
      }
      const out = await post(
        "/track/v1/trackingnumbers",
        JSON.stringify({
          includeDetailedScans: true,
          trackingInfo: numbers.map((trackingNumber) => ({
            trackingNumberInfo: { trackingNumber },
          })),
        }),
        {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
      );
      const entries = (out.output?.completeTrackResults || []).flatMap(
        (x) => x.trackResults || [],
      );
      if (!entries.length) throw new Error("Missing tracking results");
      return {
        status: 200,
        checked: new Date().toISOString(),
        results: entries.map((x) => ({
          status: x.error
            ? "Lookup failed"
            : String(x.latestStatusDetail?.code || "Unknown").slice(0, 24),
          scanCount: x.scanEvents?.length ?? null,
        })),
      };
    } catch (e) {
      return {
        status: 502,
        error: /^Provider HTTP [0-9]{3}$/.test(e.message)
          ? e.message
          : "Tracking unavailable",
      };
    } finally {
      controller = undefined;
    }
  }
  return { state, toggle, read };
}
module.exports = { createFedEx };
