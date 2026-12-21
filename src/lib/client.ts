"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export async function api<T = unknown>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (res.status === 401) {
    window.location.assign("/login");
    throw new Error("signed out");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

/**
 * Fetch JSON and keep it fresh: re-fetches every `refreshMs`, and when the
 * app comes back to the foreground. Keeps the last good data on errors so the
 * wall display never blanks out because of a flaky network.
 */
export function useApi<T>(url: string | null, refreshMs = 5 * 60_000) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<string | undefined>();
  const urlRef = useRef(url);
  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  const reload = useCallback(async () => {
    const current = urlRef.current;
    if (!current) return;
    try {
      const result = await api<T>(current);
      if (urlRef.current === current) {
        setData(result);
        setError(undefined);
      }
    } catch (e) {
      if (urlRef.current === current) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!url) return;
    urlRef.current = url;
    reload();
    const timer = setInterval(reload, refreshMs);
    const onVisible = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [url, refreshMs, reload]);

  const loading = data === undefined && error === undefined;
  return { data, error, loading, reload, setData };
}

/** Current time, re-rendering only when the value at `resolution` changes. */
export function useNow(resolution: "second" | "minute" = "minute") {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      const d = new Date();
      setNow((prev) =>
        resolution === "second" || prev.getMinutes() !== d.getMinutes() || prev.getHours() !== d.getHours() ? d : prev,
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [resolution]);
  return now;
}
