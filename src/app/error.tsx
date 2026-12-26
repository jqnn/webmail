"use client";

import { Button } from "~/components/ui/button";
import { useI18n } from "~/i18n";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const { t } = useI18n();
  return (
    <main className="grid h-full place-content-center justify-items-center gap-4 p-6 text-center">
      <p className="font-semibold">{t("errors.internal")}</p>
      <Button onClick={reset}>{t("common.retry")}</Button>
    </main>
  );
}
