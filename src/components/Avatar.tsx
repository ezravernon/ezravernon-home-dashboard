import type { Profile } from "@/lib/db/schema";

type AvatarProfile = Pick<Profile, "name" | "color" | "emoji"> & Partial<Pick<Profile, "id" | "photoVersion">>;

export const photoUrl = (p: Partial<Pick<Profile, "id" | "photoVersion">>) =>
  p.id && p.photoVersion ? `/api/profiles/${p.id}/photo?v=${p.photoVersion}` : null;

/** The profile's photo, or its emoji or initial on its colour. `photo` previews one that isn't saved yet. */
export function Avatar({ profile, size = 40, photo = photoUrl(profile) }: { profile: AvatarProfile; size?: number; photo?: string | null }) {
  const label = profile.emoji || profile.name.trim().charAt(0).toUpperCase();
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: profile.color, fontSize: size * (profile.emoji ? 0.55 : 0.45) }}
      aria-hidden
    >
      {label}
      {/* On top of the letter, so the letter shows while it loads. */}
      {/* eslint-disable-next-line @next/next/no-img-element -- already a small square JPEG */}
      {photo && <img src={photo} alt="" draggable={false} />}
    </span>
  );
}

export const PROFILE_COLORS = ["#19c3f0", "#8cc63f", "#ff7a59", "#f5b83d", "#b07cff", "#ff5fa2", "#3ddc97", "#5b8cff"];
