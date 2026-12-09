import "server-only";
import { bcFetch } from "./client";
import type {
  BigCommerceBrand,
  BigCommerceCategory,
  BigCommerceCustomField,
  BigCommerceListResponse,
  BigCommerceMetafield,
  BigCommerceProduct,
  BigCommerceSingleResponse,
  BigCommerceStoreInfo,
  BigCommerceVariant,
} from "./types";

export async function getStoreInfo(): Promise<BigCommerceStoreInfo> {
  return bcFetch<BigCommerceStoreInfo>("/store", { version: "v2" });
}

export interface ListProductsParams {
  page?: number;
  limit?: number;
  include?: string;
  dateModifiedMin?: string;
}

export async function listProductsPage(
  params: ListProductsParams = {}
): Promise<BigCommerceListResponse<BigCommerceProduct>> {
  const {
    page = 1,
    limit = 100,
    include = "variants,images,custom_fields",
    dateModifiedMin,
  } = params;

  return bcFetch<BigCommerceListResponse<BigCommerceProduct>>(
    "/catalog/products",
    {
      query: {
        page,
        limit,
        include,
        "date_modified:min": dateModifiedMin,
      },
    }
  );
}

export async function getProduct(
  productId: number,
  include = "variants,images,custom_fields"
): Promise<BigCommerceProduct> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceProduct>>(
    `/catalog/products/${productId}`,
    { query: { include } }
  );
  return res.data;
}

export async function updateProduct(
  productId: number,
  payload: Partial<BigCommerceProduct>
): Promise<BigCommerceProduct> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceProduct>>(
    `/catalog/products/${productId}`,
    {
      method: "PUT",
      body: payload,
    }
  );
  return res.data;
}

export async function deleteProduct(productId: number): Promise<void> {
  await bcFetch<void>(`/catalog/products/${productId}`, {
    method: "DELETE",
  });
}

export async function updateVariant(
  productId: number,
  variantId: number,
  payload: Partial<BigCommerceVariant>
): Promise<BigCommerceVariant> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceVariant>>(
    `/catalog/products/${productId}/variants/${variantId}`,
    {
      method: "PUT",
      body: payload,
    }
  );
  return res.data;
}

export async function listBrandsPage(
  page = 1,
  limit = 250
): Promise<BigCommerceListResponse<BigCommerceBrand>> {
  return bcFetch<BigCommerceListResponse<BigCommerceBrand>>("/catalog/brands", {
    query: { page, limit },
  });
}

export async function listCategoriesPage(
  page = 1,
  limit = 250
): Promise<BigCommerceListResponse<BigCommerceCategory>> {
  return bcFetch<BigCommerceListResponse<BigCommerceCategory>>(
    "/catalog/categories",
    {
      query: { page, limit },
    }
  );
}

// Custom Fields
export async function listProductCustomFields(
  productId: number
): Promise<BigCommerceCustomField[]> {
  const res = await bcFetch<BigCommerceListResponse<BigCommerceCustomField>>(
    `/catalog/products/${productId}/custom-fields`,
    { query: { limit: 250 } }
  );
  return res.data;
}

export async function createProductCustomField(
  productId: number,
  payload: { name: string; value: string }
): Promise<BigCommerceCustomField> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceCustomField>>(
    `/catalog/products/${productId}/custom-fields`,
    { method: "POST", body: payload }
  );
  return res.data;
}

export async function updateProductCustomField(
  productId: number,
  customFieldId: number,
  payload: { name: string; value: string }
): Promise<BigCommerceCustomField> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceCustomField>>(
    `/catalog/products/${productId}/custom-fields/${customFieldId}`,
    { method: "PUT", body: payload }
  );
  return res.data;
}

export async function deleteProductCustomField(
  productId: number,
  customFieldId: number
): Promise<void> {
  await bcFetch<void>(
    `/catalog/products/${productId}/custom-fields/${customFieldId}`,
    { method: "DELETE" }
  );
}

// Metafields
export async function listProductMetafields(
  productId: number
): Promise<BigCommerceMetafield[]> {
  const res = await bcFetch<BigCommerceListResponse<BigCommerceMetafield>>(
    `/catalog/products/${productId}/metafields`,
    { query: { limit: 250 } }
  );
  return res.data;
}

export async function createProductMetafield(
  productId: number,
  payload: {
    permission_set: string;
    namespace: string;
    key: string;
    value: string;
    description?: string;
  }
): Promise<BigCommerceMetafield> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceMetafield>>(
    `/catalog/products/${productId}/metafields`,
    { method: "POST", body: payload }
  );
  return res.data;
}

export async function updateProductMetafield(
  productId: number,
  metafieldId: number,
  payload: Partial<{
    permission_set: string;
    namespace: string;
    key: string;
    value: string;
    description: string;
  }>
): Promise<BigCommerceMetafield> {
  const res = await bcFetch<BigCommerceSingleResponse<BigCommerceMetafield>>(
    `/catalog/products/${productId}/metafields/${metafieldId}`,
    { method: "PUT", body: payload }
  );
  return res.data;
}

export async function deleteProductMetafield(
  productId: number,
  metafieldId: number
): Promise<void> {
  await bcFetch<void>(
    `/catalog/products/${productId}/metafields/${metafieldId}`,
    { method: "DELETE" }
  );
}
