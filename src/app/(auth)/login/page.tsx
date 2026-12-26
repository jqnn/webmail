import { redirect } from "next/navigation";

import { env } from "~/env";
import { getSession } from "~/server/auth/session";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getSession()) redirect("/");
  return (
    <main className="bg-sidebar grid h-full place-items-center overflow-y-auto p-6">
      <LoginForm title={env.APP_NAME} />
    </main>
  );
}
