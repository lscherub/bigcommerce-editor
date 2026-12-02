import "server-only";
import { bcFetch } from "./client";
import type {
  BigCommerceListResponse,
  BigCommerceProductImage,
  BigCommerceSingleResponse,
} from "./types";

export async function listProductImages(
  productId: number
): Promise<BigCommerceProductImage[]> {
  const res = await bcFetch<BigCommerceListResponse<BigCommerceProductImage>>(
    `/catalog/products/${productId}/images`,
    { query: { limit: 250 } }
  );
  return res.data;
}

export async function uploadProductImageFile(
  productId: number,
  file: Blob,
  filename: string,
  options?: {
    isThumbnail?: boolean;
    sortOrder?: number;
    description?: string;
  }
): Promise<BigCommerceProductImage> {
  const formData = new FormData();
  formData.append("image_file", file, filename);
  if (options?.isThumbnail !== undefined) {
    formData.append("is_thumbnail", String(options.isThumbnail));
  }
  if (options?.sortOrder !== undefined) {
    formData.append("sort_order", String(options.sortOrder));
  }
  if (options?.description !== undefined) {
    formData.append("description", options.description);
  }

  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceProductImage>>(
    `/catalog/products/${productId}/images`,
    {
      method: "POST",
      formData,
    }
  );
  return res.data;
}

export async function createProductImageFromUrl(
  productId: number,
  payload: {
    image_url: string;
    is_thumbnail?: boolean;
    sort_order?: number;
    description?: string;
  }
): Promise<BigCommerceProductImage> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceProductImage>>(
    `/catalog/products/${productId}/images`,
    {
      method: "POST",
      body: payload,
    }
  );
  return res.data;
}

export async function updateProductImage(
  productId: number,
  imageId: number,
  payload: {
    is_thumbnail?: boolean;
    sort_order?: number;
    description?: string;
  }
): Promise<BigCommerceProductImage> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceProductImage>>(
    `/catalog/products/${productId}/images/${imageId}`,
    {
      method: "PUT",
      body: payload,
    }
  );
  return res.data;
}

export async function deleteProductImage(
  productId: number,
  imageId: number
): Promise<void> {
  await bcFetch<void>(`/catalog/products/${productId}/images/${imageId}`, {
    method: "DELETE",
  });
}
