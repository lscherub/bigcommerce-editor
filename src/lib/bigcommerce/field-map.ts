export type EditableEntityType = "product" | "variant";

export interface FieldMapping {
  gridKey: string;
  bcKey: string;
  label: string;
  type: "string" | "number" | "boolean" | "stringArray" | "numberArray";
  productEditable: boolean;
  variantEditable: boolean;
}

export const PRODUCT_FIELD_MAPPINGS: FieldMapping[] = [
  { gridKey: "name", bcKey: "name", label: "Product Name", type: "string", productEditable: true, variantEditable: false },
  { gridKey: "sku", bcKey: "sku", label: "SKU", type: "string", productEditable: true, variantEditable: true },
  { gridKey: "price", bcKey: "price", label: "Price", type: "number", productEditable: true, variantEditable: true },
  { gridKey: "costPrice", bcKey: "cost_price", label: "Cost Price", type: "number", productEditable: true, variantEditable: true },
  { gridKey: "retailPrice", bcKey: "retail_price", label: "Retail Price", type: "number", productEditable: true, variantEditable: true },
  { gridKey: "salePrice", bcKey: "sale_price", label: "Sale Price", type: "number", productEditable: true, variantEditable: true },
  { gridKey: "inventoryLevel", bcKey: "inventory_level", label: "Inventory Level", type: "number", productEditable: true, variantEditable: true },
  { gridKey: "inventoryWarningLevel", bcKey: "inventory_warning_level", label: "Low Stock Warning", type: "number", productEditable: true, variantEditable: true },
  { gridKey: "inventoryTracking", bcKey: "inventory_tracking", label: "Inventory Tracking", type: "string", productEditable: true, variantEditable: false },
  { gridKey: "brandId", bcKey: "brand_id", label: "Brand ID", type: "number", productEditable: true, variantEditable: false },
  { gridKey: "isVisible", bcKey: "is_visible", label: "Visible", type: "boolean", productEditable: true, variantEditable: false },
  { gridKey: "isFeatured", bcKey: "is_featured", label: "Featured", type: "boolean", productEditable: true, variantEditable: false },
  { gridKey: "purchasingDisabled", bcKey: "purchasing_disabled", label: "Purchasing Disabled", type: "boolean", productEditable: false, variantEditable: true },
  { gridKey: "availability", bcKey: "availability", label: "Availability", type: "string", productEditable: true, variantEditable: false },
  { gridKey: "condition", bcKey: "condition", label: "Condition", type: "string", productEditable: true, variantEditable: false },
  { gridKey: "weight", bcKey: "weight", label: "Weight", type: "number", productEditable: true, variantEditable: true },
  { gridKey: "width", bcKey: "width", label: "Width", type: "number", productEditable: true, variantEditable: false },
  { gridKey: "height", bcKey: "height", label: "Height", type: "number", productEditable: true, variantEditable: false },
  { gridKey: "depth", bcKey: "depth", label: "Depth", type: "number", productEditable: true, variantEditable: false },
  { gridKey: "upc", bcKey: "upc", label: "UPC", type: "string", productEditable: true, variantEditable: true },
  { gridKey: "gtin", bcKey: "gtin", label: "GTIN", type: "string", productEditable: true, variantEditable: true },
  { gridKey: "mpn", bcKey: "mpn", label: "MPN", type: "string", productEditable: true, variantEditable: true },
  { gridKey: "sortOrder", bcKey: "sort_order", label: "Sort Order", type: "number", productEditable: true, variantEditable: false },
  { gridKey: "description", bcKey: "description", label: "Description", type: "string", productEditable: true, variantEditable: false },
  { gridKey: "pageTitle", bcKey: "page_title", label: "SEO Page Title", type: "string", productEditable: true, variantEditable: false },
  { gridKey: "metaDescription", bcKey: "meta_description", label: "Meta Description", type: "string", productEditable: true, variantEditable: false },
  { gridKey: "searchKeywords", bcKey: "search_keywords", label: "Search Keywords", type: "string", productEditable: true, variantEditable: false },
  { gridKey: "metaKeywords", bcKey: "meta_keywords", label: "Meta Keywords", type: "stringArray", productEditable: true, variantEditable: false },
  { gridKey: "categoryIds", bcKey: "categories", label: "Categories", type: "numberArray", productEditable: true, variantEditable: false },
  { gridKey: "customUrl", bcKey: "custom_url", label: "Custom URL", type: "string", productEditable: true, variantEditable: false },
];

export const FIELD_MAP_BY_GRID_KEY = new Map(
  PRODUCT_FIELD_MAPPINGS.map((m) => [m.gridKey, m])
);

/**
 * Converts a camelCase grid diff object into an official BigCommerce v3 API payload,
 * including only fields that are valid for the target entity type.
 */
export function buildBigCommercePayload(
  changes: Record<string, unknown>,
  entityType: EditableEntityType
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};

  for (const [gridKey, rawValue] of Object.entries(changes)) {
    const mapping = FIELD_MAP_BY_GRID_KEY.get(gridKey);
    if (!mapping) continue;
    if (entityType === "product" && !mapping.productEditable) continue;
    if (entityType === "variant" && !mapping.variantEditable) continue;

    if (gridKey === "customUrl") {
      const str = String(rawValue ?? "").trim();
      payload.custom_url = { url: str.startsWith("/") ? str : `/${str}`, is_customized: true };
      continue;
    }

    if (mapping.type === "number") {
      if (rawValue === null || rawValue === "") {
        if (entityType === "variant") payload[mapping.bcKey] = null;
      } else {
        const num = Number(rawValue);
        if (!Number.isNaN(num)) payload[mapping.bcKey] = num;
      }
    } else if (mapping.type === "boolean") {
      payload[mapping.bcKey] = Boolean(rawValue);
    } else if (mapping.type === "stringArray") {
      payload[mapping.bcKey] = Array.isArray(rawValue)
        ? rawValue.map(String)
        : String(rawValue ?? "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    } else if (mapping.type === "numberArray") {
      payload[mapping.bcKey] = Array.isArray(rawValue)
        ? rawValue.map(Number).filter((n) => !Number.isNaN(n))
        : [];
    } else {
      payload[mapping.bcKey] = rawValue == null ? "" : String(rawValue);
    }
  }

  return payload;
}
