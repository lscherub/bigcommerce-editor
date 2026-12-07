# Product Size Sync Implementation Audit Report — Part G

## G. Next Steps — Ordered Checklist

### Phase 1: Configure Missing Environment Variables (REQUIRED — blocks all functionality)

**bigcommer-app/.env** — Add:
```
PRICING_APP_API_URL="https://your-pricing-app-domain.com"
PRICING_APP_API_KEY="shared-secret-min-16-chars"
```
These must match the Pricing App's own .env configuration.

**webapp/.env** — Set:
```
BIGCOMMERCE_INTEGRATION_API_KEY="bc_integration_shared_secret_min_16_chars"
```
This must match the shared secret used by the BigCommerce Product Manager to authenticate the product-sizes API.

### Phase 2: Confirm Pricing App API is Deployed and Reachable

- Run `npm run build` and deploy to Vercel, or test locally with `npm run dev`
- Navigate to Product Size Sync page → "Test Connection" should show Pricing App Connected
- Or call API directly: `GET http://localhost:3000/api/integrations/bigcommerce/product-sizes` with `Authorization: Bearer <KEY>`

### Phase 3: Apply/Verify the Database Migration

- Run `prisma migrate status` (after configuring DATABASE_URL/DIRECT_URL) to check migration state
- If not applied, run `prisma migrate dev --name add_size_sync` to apply to Supabase
- Verify tables `SizeSyncRun` and `SizeSyncItem` exist via Supabase dashboard

### Phase 4: Verify Product Matching End-to-End

- Run a preview (`POST /api/size-sync/preview`) and inspect the status page
- Confirm SKUs match exactly (including leading zeros like "00042")
- Confirm active/inactive products both appear as intended
- Confirm blank Size Desc records are handled per team decision (MISSING_SIZE item vs skip)

### Phase 5: Run a Small Manual Review Test

- In the Size Sync workspace, after preview:
  - Review items with `MANUAL_REVIEW` status
  - Click "Approve" on one item → becomes selectable for apply
  - Click "Apply Selected Updates" → watch apply progress
  - Verify selected BigCommerce product's name changes only (other fields preserved)

### Phase 6: Test Approved Product Updates

After successful apply, verify:
- Only the product name was modified in BigCommerce (other fields unchanged)
- Local product cache was refreshed with new name
- SizeSyncItem `applyStatus` changed to `SUCCESS`, `matchStatus` to `UP_TO_DATE`
- Repeated preview does not re-select already-applied items

### Phase 7: Commit Changes

Commit all untracked/new files:
- `prisma/migrations/20261207191728_add_size_sync/`
- `src/app/api/size-sync/`
- `src/app/size-sync/`
- `src/components/size-sync/`
- `src/lib/pricing-app/`
- Modified: `prisma/schema.prisma`, `src/components/layout/app-shell.tsx`

### Phase 8: Deploy Only If All Above Pass

Deploy to production only after steps 1-7 are verified.

## H. Final Recommendation

**The application is NOT ready for real-world use until the following are fixed:**

1. **Configure all missing environment variables** — `PRICING_APP_API_URL`/`PRICING_APP_API_KEY` in bigcommer-app `.env` and `BIGCOMMERCE_INTEGRATION_API_KEY` in webapp `.env`. Without these, no API calls can succeed.

2. **Resolve the blank Size Desc behavior discrepancy** — decide whether blank Size Desc records should be skipped entirely (no item generated) or flagged as `MISSING_SIZE` for manual review (current implementation).

3. **Apply/verify the database migration** — Ensure `SizeSyncRun` and `SizeSyncItem` tables exist in the Supabase database.

4. **Commit and test the full workflow** — From preview through manual review to approved product updates. Verify only product names are modified, leading-zero SKUs are preserved, duplicate/ambiguous SKU matches are flagged, and repeated syncs don't append duplicate sizes.

Once these items are addressed, the implementation appears structurally sound and the size-sync workflow (preview → decision → apply → retry) is correctly designed per the specified requirements.
