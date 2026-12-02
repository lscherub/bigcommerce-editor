# Genesis Product Manager — System Architecture

## 1. Overview
**Genesis Product Manager** is a production-ready Next.js (App Router) application designed for **Genesis Nutrition** to manage its BigCommerce catalog with an Excel-grade bulk spreadsheet editor, visual media manager, and SKU-matched bulk image importer.

- **Source of Truth**: Official BigCommerce REST API (Catalog v3 & Store v2).
- **Operational Cache & Job Store**: Supabase PostgreSQL via Prisma ORM.
- **Hosting**: Vercel (serverless-safe, chunked background job processing).

---

## 2. Directory Structure
```text
src/
├── app/
│   ├── (app)/
│   │   ├── page.tsx                  # 1. Dashboard
│   │   ├── editor/page.tsx           # 2. Spreadsheet Product Editor
│   │   ├── images/page.tsx           # 3. Visual Image Manager
│   │   ├── bulk-import/page.tsx      # 4. Bulk Image Import
│   │   ├── history/page.tsx          # 5. Update History & Job Retry
│   │   └── settings/page.tsx         # 6. Connection, Sync & Preferences
│   └── api/
│       ├── health/route.ts           # DB & BigCommerce connectivity check
│       ├── sync/route.ts             # Start/trigger catalog sync
│       ├── sync/status/route.ts      # Sync progress & logs
│       ├── products/route.ts         # Paginated, filtered product cache query
│       ├── products/batch/route.ts   # Validate, diff, and enqueue product updates
│       ├── images/route.ts           # Product image CRUD, reorder, primary, copy
│       ├── bulk-import/route.ts      # SKU matching & bulk image job enqueue
│       ├── jobs/[id]/process/route.ts# Bounded batch processor for jobs
│       ├── jobs/[id]/retry/route.ts  # Retry only failed items in a job
│       └── views/route.ts            # Saved spreadsheet column layouts
├── components/
│   ├── layout/                       # AppShell, Sidebar, Topbar, ThemeToggle
│   ├── ui/                           # Reusable shadcn/ui primitives
│   ├── dashboard/                    # Catalog health metrics & recent activity
│   ├── editor/                       # AG Grid spreadsheet, review modal, column manager
│   ├── images/                       # Visual gallery, dropzone, copy modal
│   └── bulk-import/                  # Filename-to-SKU matcher & review queue
└── lib/
    ├── bigcommerce/
    │   ├── client.ts                 # Server-only BigCommerce fetch with rate limits & retries
    │   ├── types.ts                  # Official BigCommerce v3/v2 TypeScript types
    │   ├── catalog.ts                # Products, Variants, Brands, Categories, Custom Fields, Metafields
    │   └── images.ts                 # Product Images v3 endpoints
    ├── sync/
    │   └── engine.ts                 # Paginated BigCommerce -> Supabase cache sync
    ├── jobs/
    │   └── processor.ts              # Persistent job runner with bounded concurrency
    ├── db.ts                         # Prisma client singleton
    └── utils.ts                      # Tailwind merge & formatting helpers
```

---

## 3. BigCommerce API Integration
- **Authentication**: Uses `X-Auth-Token` header with `BIGCOMMERCE_ACCESS_TOKEN` against `https://api.bigcommerce.com/stores/{BIGCOMMERCE_STORE_HASH}/v3/...` (and `/v2/store` for store metadata).
- **Rate-Limit Handling**:
  - Reads `X-Rate-Limit-Requests-Left` and `X-Rate-Limit-Time-Reset-Ms`.
  - Automatically pauses before exhausting quota and retries `429` / `5xx` responses with exponential backoff + jitter.
- **Data Integrity**:
  - **Differential Updates**: Only modified fields are included in `PUT` payloads.
  - **Conflict Detection**: Compares BigCommerce `date_modified` against cached `bcDateModified` before writing.
  - **Image Preservation**: Uses `PUT /v3/catalog/products/{id}/images/{image_id}` to update `sort_order`, `is_thumbnail`, and `description` without deleting/recreating existing images.

---

## 4. Database & Background Processing
- **Prisma + Supabase PostgreSQL**: Stores `ProductCache`, `VariantCache`, `ImageCache`, `BrandCache`, `CategoryCache`, `SavedView`, `UserPreference`, `EditHistory`, `ProductUpdateJob`, `ImageUploadJob`, `JobItemResult`, `SyncLog`, and `AppSetting`.
- **Vercel-Safe Execution**: Large syncs, product updates, and bulk image uploads are broken into persistent `JobItemResult` records and processed in bounded batches via `/api/jobs/[id]/process` so no single request exceeds serverless timeouts.
