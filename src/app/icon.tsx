import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#17181b" }}>
        <div style={{ width: 300, height: 300, borderRadius: 150, display: "flex", background: "linear-gradient(90deg, #1ec8f5 50%, #8dc63f 50%)" }} />
      </div>
    ),
    size,
  );
}
