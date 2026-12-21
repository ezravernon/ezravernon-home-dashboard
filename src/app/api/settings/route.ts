import { body, json, pick } from "@/lib/api";
import { kvGet, kvSet } from "@/lib/db";
import { DEFAULT_SETTINGS, type HouseholdSettings } from "@/lib/settings";

export async function GET() {
  const saved = (await kvGet<Partial<HouseholdSettings>>("settings")) ?? {};
  return json({ ...DEFAULT_SETTINGS, ...saved });
}

export async function PATCH(request: Request) {
  const input = await body<Partial<HouseholdSettings>>(request);
  const saved = (await kvGet<Partial<HouseholdSettings>>("settings")) ?? {};
  const next = { ...DEFAULT_SETTINGS, ...saved, ...pick(input, ["themeMode", "dimStart", "dimEnd", "dimLevel", "bannerTime"]) };
  await kvSet("settings", next);
  return json(next);
}
