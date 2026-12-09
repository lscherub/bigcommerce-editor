import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  createProductImageFromUrl,
  deleteProductImage,
  listProductImages,
  updateProductImage,
  uploadProductImageFile,
} from "@/lib/bigcommerce/images";

export const dynamic = "force-dynamic";

async function syncProductImagesCache(productId: number) {
  const images = await listProductImages(productId);
  const imageIds = images.map((i) => i.id);

  if (imageIds.length > 0) {
    await prisma.imageCache.deleteMany({
      where: { bcProductId: productId, bcImageId: { notIn: imageIds } },
    });
  } else {
    await prisma.imageCache.deleteMany({
      where: { bcProductId: productId },
    });
  }

  for (const img of images) {
    await prisma.imageCache.upsert({
      where: { bcImageId: img.id },
      create: {
        bcImageId: img.id,
        bcProductId: productId,
        isThumbnail: img.is_thumbnail ?? false,
        sortOrder: img.sort_order ?? 0,
        description: img.description ?? "",
        imageFile: img.image_file ?? "",
        urlZoom: img.url_zoom ?? "",
        urlStandard: img.url_standard ?? "",
        urlThumbnail: img.url_thumbnail ?? "",
        urlTiny: img.url_tiny ?? "",
        lastSyncedAt: new Date(),
      },
      update: {
        isThumbnail: img.is_thumbnail ?? false,
        sortOrder: img.sort_order ?? 0,
        description: img.description ?? "",
        imageFile: img.image_file ?? "",
        urlZoom: img.url_zoom ?? "",
        urlStandard: img.url_standard ?? "",
        urlThumbnail: img.url_thumbnail ?? "",
        urlTiny: img.url_tiny ?? "",
        lastSyncedAt: new Date(),
      },
    });
  }

  return prisma.imageCache.findMany({
    where: { bcProductId: productId },
    orderBy: [{ isThumbnail: "desc" }, { sortOrder: "asc" }],
  });
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const productId = Number.parseInt(
      searchParams.get("productId") ?? "",
      10
    );
    const refresh = searchParams.get("refresh") === "true";

    if (Number.isNaN(productId) || productId <= 0) {
      return NextResponse.json(
        { error: "Valid productId is required" },
        { status: 400 }
      );
    }

    const images = refresh
      ? await syncProductImagesCache(productId)
      : await prisma.imageCache.findMany({
          where: { bcProductId: productId },
          orderBy: [{ isThumbnail: "desc" }, { sortOrder: "asc" }],
        });

    return NextResponse.json({ images });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch product images";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

const jsonActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("setPrimary"),
    productId: z.number().int().positive(),
    imageId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("reorder"),
    productId: z.number().int().positive(),
    orderedImageIds: z.array(z.number().int().positive()).min(1),
  }),
  z.object({
    action: z.literal("updateAlt"),
    productId: z.number().int().positive(),
    imageId: z.number().int().positive(),
    description: z.string().max(1000),
  }),
  z.object({
    action: z.literal("delete"),
    productId: z.number().int().positive(),
    imageId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("copy"),
    targetProductId: z.number().int().positive(),
    images: z
      .array(
        z.object({
          url: z.string().url(),
          description: z.string().optional().default(""),
        })
      )
      .min(1),
  }),
]);

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";

    // Multipart upload of one or more image files to a product
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const productId = Number.parseInt(
        String(formData.get("productId") ?? ""),
        10
      );
      if (Number.isNaN(productId) || productId <= 0) {
        return NextResponse.json(
          { error: "Valid productId is required" },
          { status: 400 }
        );
      }

      const files = formData.getAll("files").filter((f): f is File => f instanceof File);
      if (files.length === 0) {
        return NextResponse.json(
          { error: "No image files provided" },
          { status: 400 }
        );
      }

      const existingCount = await prisma.imageCache.count({
        where: { bcProductId: productId },
      });

      const uploaded = [];
      const uploadNotes: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const description = String(formData.get(`description_${i}`) ?? "");
        const originalFilename = String(
          formData.get(`originalFilename_${i}`) ?? file.name
        );
        const outputFormat = String(
          formData.get(`outputFormat_${i}`) ?? ""
        );
        const isThumbnail =
          existingCount === 0 && i === 0
            ? true
            : formData.get(`isThumbnail_${i}`) === "true";

        const img = await uploadProductImageFile(productId, file, file.name, {
          isThumbnail,
          sortOrder: existingCount + i,
          description: description || undefined,
        });
        uploaded.push(img);
        uploadNotes.push(
          outputFormat
            ? `${originalFilename} -> ${file.name} (${outputFormat.toUpperCase()})`
            : file.name
        );
      }

      const images = await syncProductImagesCache(productId);
      await prisma.editHistory.create({
        data: {
          bcProductId: productId,
          entityType: "image",
          fieldName: "image_upload",
          newValue: `Uploaded ${uploaded.length} image(s): ${uploadNotes.join(", ")}`.slice(0, 500),
          status: "SUCCESS",
        },
      });

      return NextResponse.json({ images, uploadedCount: uploaded.length });
    }

    // JSON actions
    const body = await req.json();
    const parsed = jsonActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid image action", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    switch (data.action) {
      case "setPrimary": {
        await updateProductImage(data.productId, data.imageId, {
          is_thumbnail: true,
        });
        const images = await syncProductImagesCache(data.productId);
        await prisma.editHistory.create({
          data: {
            bcProductId: data.productId,
            entityType: "image",
            fieldName: "is_thumbnail",
            newValue: `Image #${data.imageId} set as primary`,
            status: "SUCCESS",
          },
        });
        return NextResponse.json({ images });
      }
      case "reorder": {
        for (let idx = 0; idx < data.orderedImageIds.length; idx++) {
          await updateProductImage(data.productId, data.orderedImageIds[idx], {
            sort_order: idx,
          });
        }
        const images = await syncProductImagesCache(data.productId);
        return NextResponse.json({ images });
      }
      case "updateAlt": {
        await updateProductImage(data.productId, data.imageId, {
          description: data.description,
        });
        const images = await syncProductImagesCache(data.productId);
        return NextResponse.json({ images });
      }
      case "delete": {
        await deleteProductImage(data.productId, data.imageId);
        const images = await syncProductImagesCache(data.productId);
        await prisma.editHistory.create({
          data: {
            bcProductId: data.productId,
            entityType: "image",
            fieldName: "image_delete",
            previousValue: `Image #${data.imageId}`,
            status: "SUCCESS",
          },
        });
        return NextResponse.json({ images });
      }
      case "copy": {
        for (const img of data.images) {
          await createProductImageFromUrl(data.targetProductId, {
            image_url: img.url,
            description: img.description,
          });
        }
        const images = await syncProductImagesCache(data.targetProductId);
        await prisma.editHistory.create({
          data: {
            bcProductId: data.targetProductId,
            entityType: "image",
            fieldName: "image_copy",
            newValue: `Copied ${data.images.length} image(s)`,
            status: "SUCCESS",
          },
        });
        return NextResponse.json({
          images,
          copiedCount: data.images.length,
        });
      }
    }
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Image operation failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
