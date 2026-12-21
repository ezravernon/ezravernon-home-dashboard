"use client";

import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore } from "react";
import type { Profile } from "@/lib/db/schema";
import { DEFAULT_SETTINGS, type HouseholdSettings } from "@/lib/settings";
import { api, useApi } from "@/lib/client";

type AppState = {
  profiles: Profile[];
  profile: Profile | null;
  profilesLoaded: boolean;
  selectProfile: (id: string | null) => void;
  updateProfile: (id: string, changes: Partial<Profile>) => Promise<void>;
  reloadProfiles: () => Promise<void>;
  settings: HouseholdSettings;
  updateSettings: (changes: Partial<HouseholdSettings>) => Promise<void>;
  pickerOpen: boolean;
  setPickerOpen: (open: boolean) => void;
};

const Ctx = createContext<AppState | null>(null);
const STORAGE_KEY = "hd.profile";

/** The chosen profile is remembered per device in localStorage. */
const listeners = new Set<() => void>();
function subscribeProfile(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const readProfile = () => localStorage.getItem(STORAGE_KEY);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const profilesApi = useApi<Profile[]>("/api/profiles", 10 * 60_000);
  const settingsApi = useApi<HouseholdSettings>("/api/settings", 10 * 60_000);
  const currentId = useSyncExternalStore(subscribeProfile, readProfile, () => null);
  const [pickerRequested, setPickerOpen] = useState(false);

  const profiles = useMemo(() => profilesApi.data ?? [], [profilesApi.data]);
  const profile = profiles.find((p) => p.id === currentId) ?? null;
  const profilesLoaded = profilesApi.data !== undefined;

  // No profile chosen on this device yet (or it was deleted): show the picker.
  const pickerOpen = pickerRequested || (profilesLoaded && !profile);

  const selectProfile = useCallback((id: string | null) => {
    if (id) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
    listeners.forEach((l) => l());
    if (id) setPickerOpen(false);
  }, []);

  const { setData: setProfiles, reload: reloadProfiles } = profilesApi;
  const updateProfile = useCallback(
    async (id: string, changes: Partial<Profile>) => {
      // Optimistic: the layout editor feels instant on the iPad.
      setProfiles((list) => list?.map((p) => (p.id === id ? { ...p, ...changes } : p)));
      await api(`/api/profiles/${id}`, { method: "PATCH", body: changes });
      if (changes.isOwner !== undefined) await reloadProfiles();
    },
    [setProfiles, reloadProfiles],
  );

  const { setData: setSettings } = settingsApi;
  const settings = settingsApi.data ?? DEFAULT_SETTINGS;
  const updateSettings = useCallback(
    async (changes: Partial<HouseholdSettings>) => {
      setSettings((s) => ({ ...(s ?? DEFAULT_SETTINGS), ...changes }));
      await api("/api/settings", { method: "PATCH", body: changes });
    },
    [setSettings],
  );

  const value: AppState = {
    profiles,
    profile,
    profilesLoaded,
    selectProfile,
    updateProfile,
    reloadProfiles,
    settings,
    updateSettings,
    pickerOpen,
    setPickerOpen,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp outside AppProvider");
  return ctx;
}
