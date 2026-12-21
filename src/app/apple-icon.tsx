import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#17181b" }}>
        <div style={{ width: 104, height: 104, borderRadius: 52, display: "flex", background: "linear-gradient(90deg, #1ec8f5 50%, #8dc63f 50%)" }} />
      </div>
    ),
    size,
  );
}
