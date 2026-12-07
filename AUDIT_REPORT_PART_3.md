# Product Size Sync Implementation Audit Report — Part C

## C. BigCommerce Integration

### Components Implemented

| Component | File | Status |
|-----------|------|--------|
| BigCommerce client | `src/lib/bigcommerce/client.ts` | ✅ |
| Catalog API | `src/lib/bigcommerce/catalog.ts` | ✅ |
| BigCommerce types | `src/lib/bigcommerce/types.ts` | ✅ |
| Size matcher | `src/lib/pricing-app/size-matcher.ts` | ✅ |
| Sync status API | `src/app/api/size-sync/status/route.ts` | ✅ |
| Preview API | `src/app/api/size-sync/preview/route.ts` | ✅ |
| Decision API | `src/app/api/size-sync/decision/route.ts` | ✅ |
| Apply API | `src/app/api/size-sync/apply/route.ts` | ✅ |
| Apply-step API | `src/app/api/size-sync/apply-step/route.ts` | ✅ |
| UI workspace | `src/components/size-sync/size-sync-workspace.tsx` | ✅ |

### Size Comparison Logic (in size-matcher.ts)

The matcher `matchPricingCatalogToBigCommerce()` implements these rules:

| Rule | Condition | matchStatus | Intended? |
|------|-----------|-------------|-----------|
| No existing size | No size detected in BigCommerce name | `READY_TO_UPDATE` | ✅ Propose appending |
| Existing matching size | Size in name matches Size Desc | `UP_TO_DATE` | ✅ Mark up to date |
| Existing different size | Size detected but differs from Size Desc | `MANUAL_REVIEW` | ✅ Flag for review |
| Blank Size Desc | `sizeDesc` is empty | `MISSING_SIZE` | ⚠️ Differs from "skip" |
| Unmatched SKU | No BigCommerce product with SKU | `UNMATCHED_SKU` | ✅ Report unmatched |
| Ambiguous match | Multiple BC products or multiple sizes share SKU | `AMBIGUOUS_MATCH` | ✅ Flag for review |

### Safety Verification:

| Requirement | Status | Details |
|-------------|--------|---------|
| Exact SKU matching | ✅ | `bcBySku` Map keyed by exact trimmed SKU string |
| Leading-zero SKUs preserved | ✅ | SKUs treated as strings throughout |
| Duplicate/ambiguous detection | ✅ | `bcList.length > 1 || distinctSizes.size > 1` → AMBIGUOUS_MATCH |
| Manual review never auto-approved | ✅ | UI `isItemSelectable()` excludes `applyStatus === "SUCCESS"`; Decision API requires explicit "APPROVED"/"REJECTED" |
| Repeated syncs don't duplicate | ✅ | `isItemSelectable()` excludes UP_TO_DATE items; apply only selects READY_TO_UPDATE or APPROVED MANUAL_REVIEW items |
| Preview before update | ✅ | Preview generates run + items; Apply step fetches job items one batch at a time |
| Only selected/approved products updated | ✅ | Apply API filters by `matchStatus: "READY_TO_UPDATE"` or `reviewDecision: "APPROVED"` |
| Only product name modified | ✅ | `updateProduct(jobItem.bcProductId, { name: proposedName })` |
| Checks if name changed after preview | ✅ | Live product name compared to expectedName; conflict → MANUAL_REVIEW/CONFLICT |
| Rate limit handling | ✅ | bcFetch exponential backoff + `Retry-After` header respect |
| Partial failure handling | ✅ | Each item tracked via JobItemResult with status PENDING/RUNNING/SUCCESS/FAILED |
| Failed updates retryable | ✅ | `retryFailed` flag in Apply API re-fetches FAILED items |
| Local cache refreshed | ✅ | `upsertProductToCache(freshProduct)` after each successful update |
| Sync history recorded | ✅ | SizeSyncRun + SizeSyncItem tables persist all status |

### Issues:

1. **Blank Size Desc behavior differs from spec.** Task says "Blank Size Desc: skip." Current code returns `matchStatus: "MISSING_SIZE"` and creates a UI item flagged for review. This surfaces blank sizes rather than silently skipping them. Team must decide which behavior is correct.

2. **Missing `BIGCOMMERCE_INTEGRATION_API_KEY`** in webapp `.env` (commented out as empty). All BigCommerce product-sizes API calls return 401 without it.

3. **Missing `PRICING_APP_API_URL` / `PRICING_APP_API_KEY`** in bigcommer-app `.env`. All Pricing App API calls fail.