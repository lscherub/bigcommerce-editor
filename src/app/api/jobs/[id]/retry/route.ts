import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: jobId } = await context.params;

    const productJob = await prisma.productUpdateJob.findUnique({
      where: { id: jobId },
    });

    if (productJob) {
      const reset = await prisma.jobItemResult.updateMany({
        where: { productUpdateJobId: jobId, status: "FAILED" },
        data: { status: "PENDING", errorMessage: null },
      });

      if (reset.count === 0) {
        return NextResponse.json(
          { error: "No failed items to retry." },
          { status: 400 }
        );
      }

      const succeededCount = await prisma.jobItemResult.count({
        where: { productUpdateJobId: jobId, status: "SUCCESS" },
      });

      await prisma.productUpdateJob.update({
        where: { id: jobId },
        data: {
          status: "RUNNING",
          failedItems: 0,
          processedItems: succeededCount,
          completedAt: null,
        },
      });

      return NextResponse.json({
        ok: true,
        jobType: "product",
        retriedCount: reset.count,
      });
    }

    const imageJob = await prisma.imageUploadJob.findUnique({
      where: { id: jobId },
    });

    if (imageJob) {
      const reset = await prisma.jobItemResult.updateMany({
        where: { imageUploadJobId: jobId, status: "FAILED" },
        data: { status: "PENDING", errorMessage: null },
      });

      if (reset.count === 0) {
        return NextResponse.json(
          { error: "No failed items to retry." },
          { status: 400 }
        );
      }

      const succeededCount = await prisma.jobItemResult.count({
        where: { imageUploadJobId: jobId, status: "SUCCESS" },
      });

      await prisma.imageUploadJob.update({
        where: { id: jobId },
        data: {
          status: "RUNNING",
          failedItems: 0,
          processedItems: succeededCount,
          completedAt: null,
        },
      });

      return NextResponse.json({
        ok: true,
        jobType: "image",
        retriedCount: reset.count,
      });
    }

    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to retry job";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
