"use client";

import { useEffect } from "react";

const UTM_KEY = "tr_utm";

export interface Attribution {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  referrerHost: string | null;
}

function visitorId(): string {
  try {
    let v = localStorage.getItem("tr_vid");
    if (!v) {
      v = crypto.randomUUID();
      localStorage.setItem("tr_vid", v);
    }
    return v;
  } catch {
    return "anonymous-visitor";
  }
}

/** Reads UTM params / referrer, remembers them for the checkout (attribution), and records a page view. */
export function ProfileViewTracker({ creatorId }: { creatorId: string }) {
  useEffect(() => {
    const url = new URL(window.location.href);
    let referrerHost: string | null = null;
    try {
      referrerHost = document.referrer ? new URL(document.referrer).hostname : null;
      if (referrerHost === window.location.hostname) referrerHost = null;
    } catch {
      referrerHost = null;
    }
    const attribution: Attribution = {
      utmSource: url.searchParams.get("utm_source"),
      utmMedium: url.searchParams.get("utm_medium"),
      utmCampaign: url.searchParams.get("utm_campaign"),
      referrerHost,
    };
    try {
      if (attribution.utmSource || attribution.referrerHost) sessionStorage.setItem(UTM_KEY, JSON.stringify(attribution));
    } catch {
      // storage unavailable
    }
    const body = JSON.stringify({ event: "profile_view", creatorId, visitorId: visitorId(), ...attribution, path: url.pathname });
    void fetch("/api/analytics", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => undefined);
  }, [creatorId]);
  return null;
}

export function readAttribution(): Attribution | null {
  try {
    const raw = sessionStorage.getItem(UTM_KEY);
    return raw ? (JSON.parse(raw) as Attribution) : null;
  } catch {
    return null;
  }
}
