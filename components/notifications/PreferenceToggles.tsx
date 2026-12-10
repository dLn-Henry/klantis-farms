"use client";

import { useState, useTransition } from "react";
import { setNotificationPreference } from "@/lib/actions/notifications";
import type { NotificationType } from "@/lib/data/repositories/notifications";

export function PreferenceToggles({ types }: { types: NotificationType[] }) {
  const [state, setState] = useState(() => Object.fromEntries(types.map((t) => [t.key, t.inApp])));
  const [error, setError] = useState("");
  const [, start] = useTransition();
  const categories = Array.from(new Set(types.map((t) => t.category)));

  function toggle(t: NotificationType) {
    const next = !state[t.key];
    setState((s) => ({ ...s, [t.key]: next }));          // optimistic
    setError("");
    start(async () => {
      const r = await setNotificationPreference(t.key, next);
      if (!r.success) { setState((s) => ({ ...s, [t.key]: !next })); setError(r.error); }
    });
  }

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-sm font-semibold text-[#C62828]">{error}</p>}
      {categories.map((c) => (
        <section key={c}>
          <h3 className="text-xs font-extrabold uppercase tracking-wide text-ink-soft mb-2">{c}</h3>
          <ul className="bg-white border border-border rounded-md divide-y divide-border">
            {types.filter((t) => t.category === c).map((t) => (
              <li key={t.key} className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-bold">{t.label}</p>
                  <p className="text-xs text-ink-soft">{t.canMute ? t.description : `${t.description} Always on.`}</p>
                </div>
                <button
                  type="button" role="switch" aria-checked={state[t.key]} aria-label={t.label}
                  disabled={!t.canMute} onClick={() => toggle(t)}
                  className={`relative w-11 h-6 rounded-full flex-shrink-0 transition-colors ${state[t.key] ? "bg-green" : "bg-border"} ${t.canMute ? "" : "opacity-60 cursor-not-allowed"}`}
                >
                  <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${state[t.key] ? "left-[22px]" : "left-0.5"}`} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-xs text-ink-soft">Email and push notifications are planned; for now these control what appears in your notification centre.</p>
    </div>
  );
}
