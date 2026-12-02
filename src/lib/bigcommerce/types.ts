export interface BigCommercePagination {
  total: number;
  count: number;
  per_page: number;
  current_page: number;
  total_pages: number;
}

export interface BigCommerceMeta {
  pagination: BigCommercePagination;
}

export interface BigCommerceListResponse<T> {
  data: T[];
  meta: BigCommerceMeta;
}

export interface BigCommerceSingleResponse<T> {
  data: T;
  meta: Record<string, unknown>;
}

export interface BigCommerceStoreInfo {
  id: string;
  domain: string;
  secure_url: string;
  name: string;
  first_name?: string;
  last_name?: string;
  address?: string;
  country?: string;
  currency?: string;
  status?: string;
  plan_name?: string;
}

export interface BigCommerceCustomField {
  id: number;
  name: string;
  value: string;
}

export interface BigCommerceMetafield {
  id: number;
  permission_set: string;
  namespace: string;
  key: string;
  value: string;
  description?: string;
  resource_type: string;
  resource_id: number;
  date_created?: string;
  date_modified?: string;
}

export interface BigCommerceProductImage {
  id: number;
  product_id: number;
  is_thumbnail: boolean;
  sort_order: number;
  description: string;
  image_file: string;
  url_zoom: string;
  url_standard: string;
  url_thumbnail: string;
  url_tiny: string;
  date_modified?: string;
}

export interface BigCommerceVariantOptionValue {
  id: number;
  label: string;
  option_id: number;
  option_display_name: string;
}

export interface BigCommerceVariant {
  id: number;
  product_id: number;
  sku: string;
  sku_id?: number | null;
  price: number | null;
  calculated_price: number;
  sale_price: number | null;
  retail_price: number | null;
  cost_price: number | null;
  weight: number | null;
  width?: number | null;
  height?: number | null;
  depth?: number | null;
  is_free_shipping?: boolean;
  fixed_cost_shipping_price?: number | null;
  purchasing_disabled: boolean;
  purchasing_disabled_message?: string;
  image_url: string;
  upc: string;
  mpn: string;
  gtin: string;
  inventory_level: number;
  inventory_warning_level: number;
  bin_picking_number?: string;
  option_values: BigCommerceVariantOptionValue[];
}

export interface BigCommerceProduct {
  id: number;
  name: string;
  type: "physical" | "digital";
  sku: string;
  description: string;
  weight: number;
  width: number;
  depth: number;
  height: number;
  price: number;
  cost_price: number;
  retail_price: number;
  sale_price: number;
  calculated_price: number;
  sort_order: number;
  is_visible: boolean;
  is_featured: boolean;
  inventory_level: number;
  inventory_warning_level: number;
  inventory_tracking: "none" | "product" | "variant";
  brand_id: number;
  categories: number[];
  availability: "available" | "disabled" | "preorder";
  condition: "New" | "Used" | "Refurbished";
  page_title: string;
  meta_keywords: string[];
  meta_description: string;
  search_keywords: string;
  custom_url?: {
    url: string;
    is_customized: boolean;
  };
  gtin: string;
  mpn: string;
  upc: string;
  date_created: string;
  date_modified: string;
  variants?: BigCommerceVariant[];
  images?: BigCommerceProductImage[];
  custom_fields?: BigCommerceCustomField[];
}

export interface BigCommerceBrand {
  id: number;
  name: string;
  page_title: string;
  meta_keywords: string[];
  meta_description: string;
  image_url: string;
  search_keywords: string;
  custom_url?: {
    url: string;
    is_customized: boolean;
  };
}

export interface BigCommerceCategory {
  id: number;
  parent_id: number;
  name: string;
  description?: string;
  sort_order: number;
  page_title?: string;
  meta_description?: string;
  is_visible: boolean;
  custom_url?: {
    url: string;
    is_customized: boolean;
  };
}
