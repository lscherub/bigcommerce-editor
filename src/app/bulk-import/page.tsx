import Link from "next/link";
import { UploadCloud, ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function BulkImportPage() {
  return (
    <div className="p-6 max-w-3xl mx-auto">
      <Card>
        <CardContent className="p-6 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-primary font-semibold text-sm">
            <UploadCloud className="h-4 w-4" />
            Bulk Image Import (Phase 4)
          </div>
          <p className="text-muted-foreground">
            The Bulk Image Import tool (hundreds of supplier images, automatic
            filename-to-SKU matching, duplicate detection, review queue, and
            background BigCommerce upload jobs) will be implemented in Phase 4.
          </p>
          <Link
            href="/editor"
            className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
          >
            Return to Product Browser <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
