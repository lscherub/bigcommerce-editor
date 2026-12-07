# Product Size Sync Implementation Audit Report — Part E

## E. Issues Found

### 1. Missing Environment Variables — CRITICAL (Blocks all API calls)

| App | Missing Var | Location | Impact |
|-----|-------------|----------|--------|
| bigcommer-app | `PRICING_APP_API_URL` | `.env` line missing | `fetchAllPricingAppSizes()` throws |
| bigcommer-app | `PRICING_APP_API_KEY` | `.env` line missing | Same as above |
| webapp | `BIGCOMMERCE_INTEGRATION_API_KEY` | `.env` (commented out, empty) | All product-sizes API calls → 401 Unauthorized |

### 2. Blank Size Desc: MISSING_SIZE vs "Skip"

**File:** `src/lib/pricing-app/size-matcher.ts` (lines 117-129)

Task specification: "Blank Size Desc: skip."

Current implementation: Returns `matchStatus: "MISSING_SIZE"` with reason `"Pricing App Size Desc is blank."`

This creates a UI row flagged as "Missing Size" rather than silently skipping. The `missingSizeCount` KPI card surfaces these. The UI does not offer a way to "skip" — items are only APPROVED, REJECTED, or PENDING. Team must decide which behavior is intended.

### 3. Migration Not Committed / Live DB State Unverified

- Migration SQL at `prisma/migrations/20261207191728_add_size_sync/migration.sql` is UNTRACKED
- `prisma/schema.prisma` modifications are uncommitted
- Cannot verify if tables exist in Supabase without running migration commands

### 4. Real Credentials Committed to Repo

**File:** `BigCommerceAPI-credentials-5erw8ttwzf-riu4a8y1gqji7n4tyjqodrm8m5f8elw-1796242171281.txt`

Contains real BigCommerce credentials (store hash, access token). Should never be committed to version control. Already in `.env` as well.

### 5. Git State is Messy

- `prisma/schema.prisma` — modified (not staged)
- `src/components/layout/app-shell.tsx` — modified (not staged)
- Untracked: size-sync API routes, UI workspace, pricing-app module, migration folder

### 6. Pricing Records with Empty SKU Silently Dropped

**File:** `src/lib/pricing-app/size-matcher.ts` (lines 263-276)

Records where `!sku` (after trim) are `continue`'d without counting. They appear in `totalPricingRecords` but are lost from item evaluation entirely.