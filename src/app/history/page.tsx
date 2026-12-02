import Link from "next/link";
import { History, ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function HistoryPage() {
  return (
    <div className="p-6 max-w-3xl mx-auto">
      <Card>
        <CardContent className="p-6 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-primary font-semibold text-sm">
            <History className="h-4 w-4" />
            Update History &amp; Job Retries (Phase 5)
          </div>
          <p className="text-muted-foreground">
            Detailed field-level edit history (previous/new values, timestamps,
            operation status) and one-click retry for failed job items will be
            completed in Phase 5. Sync logs are currently available in Settings.
          </p>
          <Link
            href="/settings"
            className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
          >
            View Sync Logs in Settings <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
