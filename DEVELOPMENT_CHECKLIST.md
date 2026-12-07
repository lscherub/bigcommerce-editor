# Genesis Product Manager — Development Checklist

Legend: `[x]` Completed | `[~]` Tested against live store | `[ ]` Outstanding

## Phase 1: Foundation, BigCommerce Connection & Catalog Sync
- [x] Next.js (App Router) + TypeScript + Tailwind CSS setup
- [x] Prisma ORM + Supabase PostgreSQL schema (`prisma/schema.prisma`, `prisma.config.ts`)
- [x] `.env.example` & environment configuration
- [x] Server-only BigCommerce API v3 client (rate limiting, retries, pagination, error handling)
- [x] Application shell & navigation (Dashboard, Product Editor, Image Manager, Bulk Image Import, Update History, Settings)
- [x] Light & Dark theme support
- [x] Catalog synchronization engine (Products, Variants, Images, Brands, Categories)
- [x] Settings page with live BigCommerce & DB health check + manual sync trigger
- [x] Initial Product Browser & Dashboard connected to synced catalog
- [x] Initial Prisma migration (`prisma/migrations`)

## Phase 2: Spreadsheet Product Editor
- [x] AG Grid spreadsheet integration with light/dark theme (`src/components/editor/spreadsheet-editor.tsx`)
- [x] Multi-cell editing, Excel TSV copy/paste, fill-down (`Ctrl/Cmd+D` & button)
- [x] Search (SKU, name, brand, product ID), column sort & filter
- [x] Column show/hide, resize, reorder, and saved column layouts (`/api/views`)
- [x] Pending changes state, `beforeunload` protection, external conflict detection, and Review & Save modal (`src/components/editor/review-save-modal.tsx`)
- [x] Differential BigCommerce updates (`/api/products/batch`, `/api/jobs/[id]/process`) & Excel `.xlsx` export (`exceljs`)

## Phase 3: Visual Image Manager
- [x] Searchable product list (left) + visual image gallery (right) (`src/components/images/image-manager.tsx`)
- [x] Filter products with 0 images or 1 image
- [x] Drag-and-drop & multi-file image upload with pre-upload preview
- [x] Reorder images & set primary (`is_thumbnail`) via `PUT` without deleting/recreating (`/api/images`)
- [x] Edit alt text (`description`), delete with confirmation, copy images between products, refresh from BigCommerce

## Phase 4: Bulk Image Import
- [x] Multi-hundred file dropzone (`src/components/bulk-import/bulk-importer.tsx`)
- [x] Automatic SKU matching (`06795300286.jpg`, `07852200456-front.jpg`, etc.) (`/api/bulk-import/match`)
- [x] Review screen: match corrections, multi-image assignment, primary selection, ordering
- [x] Unmatched/ambiguous review queue & SHA-256 / store duplicate image detection
- [x] Persistent background upload job (`/api/bulk-import/jobs`, `/api/bulk-import/upload-item`) with retry (`/api/jobs/[id]/retry`)

## Phase 5: Variants, Custom Fields, Metafields, History & Dashboard
- [x] Variant-level vs product-level editing distinction in Spreadsheet Editor
- [x] Custom fields & metafields drawer (`/api/products/[id]/extras`, `src/components/editor/extras-drawer.tsx`)
- [x] Full Update History & Bulk Job history (`/history`, `/api/history`)
- [x] Retry failed job items without repeating successful ones (`/api/jobs/[id]/retry`)
- [x] Full Dashboard analytics (total, active, inactive, no images, missing description, missing SEO, failed ops, recent jobs)
- [x] Application preferences persistence (`/api/preferences`, `/settings`)
