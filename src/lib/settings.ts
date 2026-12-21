/** Household-wide display settings (stored in the kv table under "settings"). */
export type HouseholdSettings = {
  /** "auto" follows sunrise/sunset in Victoria. */
  themeMode: "auto" | "light" | "dark";
  /** Night dimming window, local "HH:mm". */
  dimStart: string;
  dimEnd: string;
  /** 0 = no dimming, 0.9 = very dark. */
  dimLevel: number;
  /** When the morning banner appears, local "HH:mm". */
  bannerTime: string;
};

export const DEFAULT_SETTINGS: HouseholdSettings = {
  themeMode: "auto",
  dimStart: "22:00",
  dimEnd: "06:00",
  dimLevel: 0.85,
  bannerTime: "06:00",
};
