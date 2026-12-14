import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SkillExchange",
    short_name: "SkillExchange",
    description:
      "Learn a skill. Prove it. Earn by teaching it. Peer-verified lessons, assessments, and verifiable certificates.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0F172A",
    theme_color: "#4F46E5",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
