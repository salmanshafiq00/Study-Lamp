import Link from "next/link";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function AppNotFound() {
  return (
    <Page width="narrow" className="py-8">
      <PageHeader title="Page not found" />
      <Card>
        <CardContent className="space-y-4 p-6 text-center">
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-semibold">We couldn&apos;t find that page</h2>
            <p className="text-sm text-muted-foreground">
              The link may have moved or no longer exists.
            </p>
          </div>
          <div className="flex justify-center">
            <Button asChild>
              <Link href="/dashboard">Go to Home</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </Page>
  );
}
