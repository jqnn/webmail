"use client";

import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { useI18n } from "~/i18n";
import { explainFailure } from "~/lib/failure";
import { loadPage } from "~/lib/load-page";
import { api } from "~/trpc/react";

export function LoginForm({ title }: { title: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const signIn = api.account.signIn.useMutation({
    meta: { quiet: true },
    // A full page load: the lists then arrive together with the page.
    onSuccess: () => loadPage("/"),
  });
  return (
    <form
      className="bg-background w-full max-w-sm space-y-5 rounded-2xl border p-7 sm:p-8"
      onSubmit={(event) => {
        event.preventDefault();
        signIn.mutate({ email, password });
      }}
    >
      <h1 className="text-2xl leading-tight font-semibold tracking-tight">
        {title}
      </h1>
      {signIn.error && (
        <p
          role="alert"
          className="bg-destructive/10 text-destructive rounded-[9px] px-3.5 py-2.5 text-sm"
        >
          {explainFailure(signIn.error, i18n).text}
        </p>
      )}
      <div className="space-y-2">
        <Label htmlFor="email">{t("login.email")}</Label>
        <Input
          id="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoFocus
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">{t("login.password")}</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      <Button
        type="submit"
        size="lg"
        className="w-full"
        busy={signIn.isPending || signIn.isSuccess}
      >
        {t("login.title")}
      </Button>
    </form>
  );
}
