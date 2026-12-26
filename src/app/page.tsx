import { redirect } from "next/navigation";

import { MailLoader } from "~/components/mail/loader";
import { env } from "~/env";
import { getSession } from "~/server/auth/session";
import { api, HydrateClient } from "~/trpc/server";

export default async function MailPage({
  searchParams,
}: {
  searchParams: Promise<{ f?: string; a?: string }>;
}) {
  if (!(await getSession())) redirect("/login");
  const { f = "INBOX", a } = await searchParams;
  // Already on their way while the browser is still loading the interface.
  void api.account.get.prefetch();
  void api.mail.folders.prefetch();
  void api.mail.list.prefetchInfinite({ folder: f, address: a });
  return (
    <HydrateClient>
      <MailLoader title={env.APP_NAME} />
    </HydrateClient>
  );
}
