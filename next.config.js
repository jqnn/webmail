import "./src/env.js";

import createNextIntlPlugin from "next-intl/plugin";

/** @type {import("next").NextConfig} */
const config = {
  // Self-contained package for the Docker image, see Dockerfile.
  output: process.env.STANDALONE ? "standalone" : undefined,
  poweredByHeader: false,
  // Both read files of their own at runtime.
  serverExternalPackages: ["imapflow", "nodemailer"],
};

export default createNextIntlPlugin("./src/i18n/request.ts")(config);
