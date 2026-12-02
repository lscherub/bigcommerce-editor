import Link from "next/link";
import { Images, ArrowRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

export default function ImageManagerPage() {
  return (
    <div className="p-6 max-w-3xl mx-auto">
      <Card>
        <CardContent className="p-6 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-primary font-semibold text-sm">
            <Images className="h-4 w-4" />
            Visual Image Manager (Phase 3)
          </div>
          <p className="text-muted-foreground">
            The Visual Image Manager workspace (searchable product list,
            drag-and-drop multi-upload, image reordering, primary thumbnail
            selection, alt text editing, and cross-product image copying) will
            be implemented in Phase 3 after Phase 1 verification and Phase 2
            Spreadsheet Editor.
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
