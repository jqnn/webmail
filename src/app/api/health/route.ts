export const dynamic = "force-dynamic";

/** Sign of life of the webmail, e.g. for the Docker health check. */
export function GET() {
  return Response.json({ status: "ok" });
}
