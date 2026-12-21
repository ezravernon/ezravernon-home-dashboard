import type { Profile, WidgetPlacement } from "@/lib/db/schema";

/** Props every widget component receives. */
export type WidgetProps = {
  placement: WidgetPlacement;
  profile: Profile;
};
