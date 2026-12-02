# Genesis Product Manager

Production-ready BigCommerce bulk product editor and visual image management system for **Genesis Nutrition**, built with Next.js (App Router), TypeScript, Tailwind CSS, Prisma ORM, and Supabase PostgreSQL.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system design and [DEVELOPMENT_CHECKLIST.md](./DEVELOPMENT_CHECKLIST.md) for phased progress.

## Setup (Local Development)

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` and fill in your BigCommerce API credentials and Supabase PostgreSQL connection strings (`DATABASE_URL` and `DIRECT_URL`).
   ```bash
   cp .env.example .env
   ```

3. **Run Prisma migrations**:
   ```bash
   npx prisma migrate dev --name init
   ```

4. **Start the development server**:
   ```bash
   npm run dev
   ```

5. **Verify & Sync**:
   Open `http://localhost:3000/settings` to verify BigCommerce & Supabase connectivity and run your first catalog synchronization.

## Production Deployment (Vercel + Supabase)

- Set `BIGCOMMERCE_STORE_HASH`, `BIGCOMMERCE_ACCESS_TOKEN`, `DATABASE_URL`, and `DIRECT_URL` in Vercel Environment Variables.
- Run `npx prisma migrate deploy` against your production Supabase database during deployment.
