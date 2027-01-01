import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function RootNotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center justify-center px-6 py-12">
      <Card className="w-full">
        <CardContent className="space-y-4 p-6 text-center">
          <div className="space-y-1.5">
            <h1 className="font-display text-xl font-semibold">Page not found</h1>
            <p className="text-sm text-muted-foreground">
              The page you requested does not exist or may have moved.
            </p>
          </div>
          <div className="flex justify-center">
            <Button asChild>
              <Link href="/">Go to home</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
