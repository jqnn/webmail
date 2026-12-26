/** Health check for Docker. The image contains neither curl nor a need for it. */
import http from "node:http";

http
  .get(
    {
      host: "127.0.0.1",
      port: process.env.PORT ?? 3000,
      path: "/api/health",
      timeout: 4000,
    },
    (res) => process.exit(res.statusCode === 200 ? 0 : 1),
  )
  .on("timeout", () => process.exit(1))
  .on("error", () => process.exit(1));
