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
- [ ] Run initial Prisma migration (`npx prisma migrate dev --name init`) against Supabase
- [ ] Live verification against Genesis Nutrition BigCommerce store

## Phase 2: Spreadsheet Product Editor
- [ ] AG Grid spreadsheet integration with high-density theme (light/dark)
- [ ] Multi-cell editing, Excel copy/paste, fill-down handle
- [ ] Search (SKU, name, brand, product ID), column sort & filter
- [ ] Column show/hide, resize, reorder, and saved column layouts (`SavedView`)
- [ ] Pending changes state, validation, external conflict detection, and Review & Save modal
- [ ] Differential BigCommerce updates & Excel export

## Phase 3: Visual Image Manager
- [ ] Searchable product list (left) + visual image gallery (right)
- [ ] Filter products with 0 images or 1 image
- [ ] Drag-and-drop & multi-file image upload
- [ ] Reorder images & set primary (`is_thumbnail`) without deleting/recreating
- [ ] Edit alt text (`description`), delete with confirmation, copy images between products

## Phase 4: Bulk Image Import
- [ ] Multi-hundred file dropzone
- [ ] Automatic SKU matching (`06795300286.jpg`, `07852200456-front.jpg`, etc.)
- [ ] Review screen: match corrections, multi-image assignment, primary selection, ordering
- [ ] Unmatched/uncertain review queue & duplicate image detection
- [ ] Background job upload with progress tracking & retry

## Phase 5: Variants, Custom Fields, Metafields, History & Dashboard
- [ ] Variant-level vs product-level editing distinction in Spreadsheet Editor
- [ ] Custom fields & metafields management
- [ ] Full Update History (previous/new values, timestamps, status)
- [ ] Retry failed job items without repeating successful ones
- [ ] Full Dashboard analytics (missing descriptions, missing SEO, no images, recent ops)
- [ ] README, deployment guide, and GitHub/Vercel readiness check
