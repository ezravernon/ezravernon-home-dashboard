/** Shapes shared by the Google settings API and UI. */
export type GoogleCalendarInfo = {
  id: string;
  name: string;
  color: string;
  primary: boolean;
  readOnly: boolean;
  /** The dashboard calendar it syncs with. */
  linkedTo: string | null;
};

/** `target`: a dashboard calendar id, "new" or "skip". */
export type GoogleLink = { googleId: string; target: string };
