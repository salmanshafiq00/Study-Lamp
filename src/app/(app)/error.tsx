"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("App route error:", error);
  }, [error]);

  return (
    <Page width="narrow" className="py-8">
      <PageHeader title="Something went wrong" />
      <Card>
        <CardContent className="space-y-4 p-6 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <AlertTriangle className="h-5 w-5" aria-hidden />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-semibold">We couldn&apos;t load this view</h2>
            <p className="text-sm text-muted-foreground">
              Your saved data is safe. Try loading this page again, or return to Home.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <Button type="button" onClick={reset}>
              <RotateCcw className="h-4 w-4" aria-hidden />
              Try again
            </Button>
            <Button variant="outline" asChild>
              <Link href="/dashboard">Go to Home</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </Page>
  );
}
