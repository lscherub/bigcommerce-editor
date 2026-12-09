import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { uploadProductImageFile } from "@/lib/bigcommerce/images";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let itemId = "";
  let jobId = "";

  try {
    const formData = await req.formData();
    jobId = String(formData.get("jobId") ?? "");
    itemId = String(formData.get("itemId") ?? "");
    const productId = Number.parseInt(
      String(formData.get("productId") ?? ""),
      10
    );
    const isThumbnail = formData.get("isThumbnail") === "true";
    const sortOrder =
      Number.parseInt(String(formData.get("sortOrder") ?? "0"), 10) || 0;
    const imageHash = String(formData.get("imageHash") ?? "") || null;
    const originalFilename = String(formData.get("originalFilename") ?? "");
    const outputFormat = String(formData.get("outputFormat") ?? "");
    const file = formData.get("file");

    if (!jobId || !itemId || Number.isNaN(productId) || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing required upload fields" },
        { status: 400 }
      );
    }

    await prisma.jobItemResult.update({
      where: { id: itemId },
      data: { status: "RUNNING", attempts: { increment: 1 } },
    });

    const uploaded = await uploadProductImageFile(productId, file, file.name, {
      isThumbnail,
      sortOrder,
    });

    await prisma.imageCache.upsert({
      where: { bcImageId: uploaded.id },
      create: {
        bcImageId: uploaded.id,
        bcProductId: productId,
        isThumbnail: uploaded.is_thumbnail ?? isThumbnail,
        sortOrder: uploaded.sort_order ?? sortOrder,
        description: uploaded.description ?? "",
        imageFile: uploaded.image_file || file.name,
        urlZoom: uploaded.url_zoom ?? "",
        urlStandard: uploaded.url_standard ?? "",
        urlThumbnail: uploaded.url_thumbnail ?? "",
        urlTiny: uploaded.url_tiny ?? "",
        imageHash,
        lastSyncedAt: new Date(),
      },
      update: {
        isThumbnail: uploaded.is_thumbnail ?? isThumbnail,
        sortOrder: uploaded.sort_order ?? sortOrder,
        imageFile: uploaded.image_file || file.name,
        urlZoom: uploaded.url_zoom ?? "",
        urlStandard: uploaded.url_standard ?? "",
        urlThumbnail: uploaded.url_thumbnail ?? "",
        urlTiny: uploaded.url_tiny ?? "",
        imageHash,
        lastSyncedAt: new Date(),
      },
    });

    await prisma.jobItemResult.update({
      where: { id: itemId },
      data: {
        status: "SUCCESS",
        responseJson: uploaded as unknown as object,
        errorMessage: null,
      },
    });

    await prisma.editHistory.create({
      data: {
        bcProductId: productId,
        entityType: "image",
        fieldName: "bulk_image_upload",
        newValue:
          outputFormat && originalFilename
            ? `${originalFilename} -> ${file.name} (${outputFormat.toUpperCase()})`
            : file.name,
        status: "SUCCESS",
        jobId,
      },
    });
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Image upload failed";
    if (itemId) {
      await prisma.jobItemResult
        .update({
          where: { id: itemId },
          data: { status: "FAILED", errorMessage },
        })
        .catch(() => undefined);
    }
    if (!jobId) {
      return NextResponse.json({ error: errorMessage }, { status: 500 });
    }
  }

  // Recompute job totals
  const [remainingPending, succeededCount, failedCount] = await Promise.all([
    prisma.jobItemResult.count({
      where: { imageUploadJobId: jobId, status: "PENDING" },
    }),
    prisma.jobItemResult.count({
      where: { imageUploadJobId: jobId, status: "SUCCESS" },
    }),
    prisma.jobItemResult.count({
      where: { imageUploadJobId: jobId, status: "FAILED" },
    }),
  ]);

  const isDone = remainingPending === 0;
  const finalStatus = !isDone
    ? "RUNNING"
    : failedCount === 0
      ? "COMPLETED"
      : succeededCount > 0
        ? "PARTIAL_FAILURE"
        : "FAILED";

  const job = await prisma.imageUploadJob.update({
    where: { id: jobId },
    data: {
      status: finalStatus,
      processedItems: succeededCount + failedCount,
      succeededItems: succeededCount,
      failedItems: failedCount,
      completedAt: isDone ? new Date() : undefined,
    },
  });

  const itemResult = await prisma.jobItemResult.findUnique({
    where: { id: itemId },
    select: { id: true, status: true, errorMessage: true },
  });

  return NextResponse.json({ job, item: itemResult });
}
