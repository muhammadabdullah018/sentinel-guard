"use client";
import { createBrowserClient } from "@supabase/ssr";
import { useEffect, useRef, useState } from "react";
import { load, RequestFailed } from "./client";
import type { MailState } from "./types";

/** Calls back when a scan is stored, and once after every (re)connection. A burst of scans counts as one. */
export function useNewScans(url: string, publishableKey: string, onNew: () => void) {
  const [live, setLive] = useState(false);
  const call = useRef(onNew);
  call.current = onNew;
  useEffect(() => {
    if (!url) return;
    const supabase = createBrowserClient(url, publishableKey, { cookieOptions: { sameSite: "lax", secure: location.protocol === "https:" } });
    let closed = false;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(soon); soon = setTimeout(() => call.current(), 300); };
    const channel = supabase.channel(`scans-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "scan_events" }, later);
    // The socket needs the operator's token, or the row rules hide every event.
    supabase.auth.getSession().then(({ data }) => {
      if (closed) return;
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel.subscribe((status) => { if (!closed) { setLive(status === "SUBSCRIBED"); if (status === "SUBSCRIBED") later(); } });
    });
    return () => { closed = true; clearTimeout(soon); supabase.removeChannel(channel); };
  }, [url, publishableKey]);
  return live;
}

/** What Mail Guard is doing, asked every two seconds while the page is visible. Null where it is switched off. */
export function useMail() {
  const [mail, setMail] = useState<MailState | null>(null);
  useEffect(() => {
    let over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      clearTimeout(timer);
      if (over) return;
      if (!document.hidden) {
        try {
          const now = await load<MailState>("mail");
          if (over) return;
          // The same answer keeps the same object, so nothing is drawn again for no reason.
          setMail((old) => (JSON.stringify(old) === JSON.stringify(now) ? old : now));
        } catch (error) {
          if (error instanceof RequestFailed && error.problem.status === 404) over = true; // off on this server
        }
      }
      if (!over) timer = setTimeout(ask, 2000);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { over = true; clearTimeout(timer); document.removeEventListener("visibilitychange", ask); };
  }, []);
  return mail;
}
