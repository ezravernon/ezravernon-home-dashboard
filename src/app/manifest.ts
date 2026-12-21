import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Home",
    short_name: "Home",
    start_url: "/",
    display: "standalone",
    orientation: "landscape",
    background_color: "#0f1012",
    theme_color: "#0f1012",
    icons: [{ src: "/icon", sizes: "512x512", type: "image/png" }],
  };
}
