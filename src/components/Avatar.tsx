import type { Profile } from "@/lib/db/schema";

export function Avatar({ profile, size = 40 }: { profile: Pick<Profile, "name" | "color" | "emoji">; size?: number }) {
  const label = profile.emoji || profile.name.trim().charAt(0).toUpperCase();
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: profile.color, fontSize: size * (profile.emoji ? 0.55 : 0.45) }}
      aria-hidden
    >
      {label}
    </span>
  );
}

export const PROFILE_COLORS = ["#19c3f0", "#8cc63f", "#ff7a59", "#f5b83d", "#b07cff", "#ff5fa2", "#3ddc97", "#5b8cff"];
