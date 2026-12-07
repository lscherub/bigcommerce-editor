export interface ProductApiRecord {
  bcProductId: number;
  name: string;
  sku: string;
  type: string;
  price: number;
  costPrice: number;
  retailPrice: number;
  salePrice: number;
  calculatedPrice: number;
  inventoryLevel: number;
  inventoryWarningLevel: number;
  inventoryTracking: string;
  brandId: number | null;
  brandName: string | null;
  categoryIds: number[];
  isVisible: boolean;
  isFeatured: boolean;
  availability: string;
  condition: string;
  weight: number;
  width: number;
  height: number;
  depth: number;
  description: string;
  pageTitle: string;
  metaDescription: string;
  metaKeywords: string[];
  searchKeywords: string;
  customUrl: string;
  gtin: string;
  mpn: string;
  upc: string;
  sortOrder: number;
  bcDateModified: string | null;
  images: Array<{
    bcImageId: number;
    urlTiny: string;
    urlThumbnail: string;
    isThumbnail: boolean;
  }>;
  variants: Array<{
    bcVariantId: number;
    bcProductId: number;
    sku: string;
    price: number | null;
    costPrice: number | null;
    retailPrice: number | null;
    salePrice: number | null;
    inventoryLevel: number;
    inventoryWarningLevel: number;
    purchasingDisabled: boolean;
    optionValuesJson: Array<{
      option_display_name: string;
      label: string;
    }> | null;
    imageUrl: string | null;
    gtin: string;
    mpn: string;
    upc: string;
    weight: number | null;
  }>;
}

export interface GridRow {
  rowKey: string;
  entityType: "product" | "variant";
  bcProductId: number;
  bcVariantId: number | null;
  optionSummary: string;
  thumbnailUrl: string | null;
  name: string;
  sku: string;
  type: string;
  price: number | null;
  costPrice: number | null;
  retailPrice: number | null;
  salePrice: number | null;
  inventoryLevel: number;
  inventoryWarningLevel: number;
  inventoryTracking: string;
  brandId: number | null;
  brandName: string;
  categoryIds: number[];
  isVisible: boolean;
  isFeatured: boolean;
  purchasingDisabled: boolean;
  availability: string;
  condition: string;
  weight: number | null;
  width: number;
  height: number;
  depth: number;
  upc: string;
  gtin: string;
  mpn: string;
  sortOrder: number;
  description: string;
  pageTitle: string;
  metaDescription: string;
  searchKeywords: string;
  customUrl: string;
  variantsCount: number;
  imagesCount: number;
  bcDateModified: string | null;
}

export interface PendingFieldChange {
  oldValue: unknown;
  newValue: unknown;
}

export type PendingEditMap = Record<string, Record<string, PendingFieldChange>>;

export interface SavedViewRecord {
  id: string;
  name: string;
  description: string;
  columnsJson: unknown;
  filtersJson: unknown;
  sortJson: unknown;
  isDefault: boolean;
  updatedAt: string;
}
