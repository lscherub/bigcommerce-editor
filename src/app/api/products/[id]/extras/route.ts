import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createProductCustomField,
  createProductMetafield,
  deleteProductCustomField,
  deleteProductMetafield,
  listProductCustomFields,
  listProductMetafields,
  updateProductCustomField,
  updateProductMetafield,
} from "@/lib/bigcommerce/catalog";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number.parseInt(id, 10);
    if (Number.isNaN(productId)) {
      return NextResponse.json({ error: "Invalid product ID" }, { status: 400 });
    }

    const [customFields, metafields] = await Promise.all([
      listProductCustomFields(productId),
      listProductMetafields(productId).catch(() => []),
    ]);

    await prisma.productCache.update({
      where: { bcProductId: productId },
      data: {
        customFieldsJson: customFields as unknown as object,
        metafieldsJson: metafields as unknown as object,
      },
    }).catch(() => undefined);

    return NextResponse.json({ customFields, metafields });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load product extras";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("createCustomField"),
    name: z.string().min(1),
    value: z.string(),
  }),
  z.object({
    action: z.literal("updateCustomField"),
    customFieldId: z.number().int().positive(),
    name: z.string().min(1),
    value: z.string(),
  }),
  z.object({
    action: z.literal("deleteCustomField"),
    customFieldId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("createMetafield"),
    permission_set: z.string().default("read_and_sf_access"),
    namespace: z.string().min(1),
    key: z.string().min(1),
    value: z.string(),
    description: z.string().optional(),
  }),
  z.object({
    action: z.literal("updateMetafield"),
    metafieldId: z.number().int().positive(),
    value: z.string(),
    description: z.string().optional(),
  }),
  z.object({
    action: z.literal("deleteMetafield"),
    metafieldId: z.number().int().positive(),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number.parseInt(id, 10);
    if (Number.isNaN(productId)) {
      return NextResponse.json({ error: "Invalid product ID" }, { status: 400 });
    }

    const body = await req.json();
    const parsed = actionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    switch (data.action) {
      case "createCustomField":
        await createProductCustomField(productId, {
          name: data.name,
          value: data.value,
        });
        break;
      case "updateCustomField":
        await updateProductCustomField(productId, data.customFieldId, {
          name: data.name,
          value: data.value,
        });
        break;
      case "deleteCustomField":
        await deleteProductCustomField(productId, data.customFieldId);
        break;
      case "createMetafield":
        await createProductMetafield(productId, {
          permission_set: data.permission_set,
          namespace: data.namespace,
          key: data.key,
          value: data.value,
          description: data.description,
        });
        break;
      case "updateMetafield":
        await updateProductMetafield(productId, data.metafieldId, {
          value: data.value,
          description: data.description,
        });
        break;
      case "deleteMetafield":
        await deleteProductMetafield(productId, data.metafieldId);
        break;
    }

    const [customFields, metafields] = await Promise.all([
      listProductCustomFields(productId),
      listProductMetafields(productId).catch(() => []),
    ]);

    return NextResponse.json({ customFields, metafields });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update product extras";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
