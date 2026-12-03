import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Life Hub — Work, Finances, Gym & Health",
    short_name: "Life Hub",
    description:
      "Your central daily software for self-employed work, wealth building, gym progression, and physical health.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0e1015",
    theme_color: "#0e1015",
    icons: [
      {
        src: "/icon",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/apple-icon",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  };
}
