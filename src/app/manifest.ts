import type { MetadataRoute } from "next";

import { env } from "~/env";

export const dynamic = "force-dynamic";

/** So that the webmail can be put on the home screen of a phone. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: env.APP_NAME,
    short_name: env.APP_NAME,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#f5f4f7",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
