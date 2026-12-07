import Link from "next/link";
import {
  Package,
  Eye,
  EyeOff,
  ImageOff,
  FileWarning,
  SearchX,
  AlertCircle,
  ArrowRight,
  Settings,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function getDashboardData() {
  try {
    const [
      totalProducts,
      activeProducts,
      inactiveProducts,
      productsWithoutImages,
      missingDescription,
      missingSeo,
      recentlyModified,
      recentSyncs,
      recentJobs,
      recentImageJobs,
      failedOperations,
    ] = await Promise.all([
      prisma.productCache.count(),
      prisma.productCache.count({ where: { isVisible: true } }),
      prisma.productCache.count({ where: { isVisible: false } }),
      prisma.productCache.count({ where: { images: { none: {} } } }),
      prisma.productCache.count({ where: { description: "" } }),
      prisma.productCache.count({
        where: { OR: [{ pageTitle: "" }, { metaDescription: "" }] },
      }),
      prisma.productCache.findMany({
        orderBy: { bcDateModified: "desc" },
        take: 8,
        select: {
          bcProductId: true,
          sku: true,
          name: true,
          brandName: true,
          price: true,
          isVisible: true,
          bcDateModified: true,
        },
      }),
      prisma.syncLog.findMany({
        orderBy: { startedAt: "desc" },
        take: 4,
      }),
      prisma.productUpdateJob.findMany({
        orderBy: { createdAt: "desc" },
        take: 4,
      }),
      prisma.imageUploadJob.findMany({
        orderBy: { createdAt: "desc" },
        take: 4,
      }),
      prisma.jobItemResult.count({
        where: { status: "FAILED" },
      }),
    ]);

    return {
      dbReady: true,
      error: null as string | null,
      metrics: {
        totalProducts,
        activeProducts,
        inactiveProducts,
        productsWithoutImages,
        missingDescription,
        missingSeo,
        failedOperations,
      },
      recentlyModified,
      recentSyncs,
      recentJobs,
      recentImageJobs,
    };
  } catch (err) {
    return {
      dbReady: false,
      error:
        err instanceof Error ? err.message : "Database not yet configured.",
      metrics: {
        totalProducts: 0,
        activeProducts: 0,
        inactiveProducts: 0,
        productsWithoutImages: 0,
        missingDescription: 0,
        missingSeo: 0,
        failedOperations: 0,
      },
      recentlyModified: [],
      recentSyncs: [],
      recentJobs: [],
      recentImageJobs: [],
    };
  }
}

export default async function DashboardPage() {
  const data = await getDashboardData();

  const statCards = [
    {
      label: "Total Products",
      value: data.metrics.totalProducts,
      icon: Package,
      href: "/editor",
      tone: "text-foreground",
    },
    {
      label: "Active / Visible",
      value: data.metrics.activeProducts,
      icon: Eye,
      href: "/editor?visibility=visible",
      tone: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Hidden / Inactive",
      value: data.metrics.inactiveProducts,
      icon: EyeOff,
      href: "/editor?visibility=hidden",
      tone: "text-muted-foreground",
    },
    {
      label: "Without Images",
      value: data.metrics.productsWithoutImages,
      icon: ImageOff,
      href: "/images?filter=none",
      tone: "text-amber-600 dark:text-amber-400",
    },
    {
      label: "Missing Description",
      value: data.metrics.missingDescription,
      icon: FileWarning,
      href: "/editor",
      tone: "text-amber-600 dark:text-amber-400",
    },
    {
      label: "Missing SEO Fields",
      value: data.metrics.missingSeo,
      icon: SearchX,
      href: "/editor",
      tone: "text-amber-600 dark:text-amber-400",
    },
    {
      label: "Failed Operations",
      value: data.metrics.failedOperations,
      icon: AlertCircle,
      href: "/history",
      tone:
        data.metrics.failedOperations > 0
          ? "text-red-600 dark:text-red-400"
          : "text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Genesis Nutrition — Catalog Overview
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time health metrics from your synchronized BigCommerce catalog.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 text-xs font-medium hover:bg-surface-muted transition-colors"
          >
            <Settings className="h-3.5 w-3.5" />
            Sync &amp; Connection
          </Link>
          <Link
            href="/editor"
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity"
          >
            Open Product Editor
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {!data.dbReady && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="flex items-center justify-between gap-4 py-4 text-xs">
            <div>
              <p className="font-semibold text-amber-700 dark:text-amber-400">
                Database &amp; Store Setup Required
              </p>
              <p className="text-muted-foreground mt-0.5">
                Configure your Supabase PostgreSQL and BigCommerce credentials
                in <code className="font-mono">.env</code>, run Prisma
                migrations, and trigger your first catalog sync in Settings.
              </p>
            </div>
            <Link
              href="/settings"
              className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              Go to Settings
            </Link>
          </CardContent>
        </Card>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <Link key={stat.label} href={stat.href}>
              <Card className="hover:border-border-strong transition-colors h-full">
                <CardContent className="p-3.5">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span className="text-[11px] font-medium">
                      {stat.label}
                    </span>
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <div className={`text-xl font-semibold mt-1.5 ${stat.tone}`}>
                    {formatNumber(stat.value)}
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      {/* Recently Modified & Recent Operations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recently Modified Products</CardTitle>
            <Link
              href="/editor"
              className="text-xs text-primary hover:underline"
            >
              View all in Editor
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-surface-muted/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2">ID</th>
                    <th className="px-4 py-2">SKU</th>
                    <th className="px-4 py-2">Product Name</th>
                    <th className="px-4 py-2">Brand</th>
                    <th className="px-4 py-2">Status</th>
                    <th className="px-4 py-2">Modified</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.recentlyModified.length > 0 ? (
                    data.recentlyModified.map((p) => (
                      <tr
                        key={p.bcProductId}
                        className="hover:bg-surface-muted/40"
                      >
                        <td className="px-4 py-2 font-mono text-muted-foreground">
                          {p.bcProductId}
                        </td>
                        <td className="px-4 py-2 font-mono">
                          {p.sku || "—"}
                        </td>
                        <td className="px-4 py-2 font-medium max-w-xs truncate">
                          {p.name}
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">
                          {p.brandName ?? "—"}
                        </td>
                        <td className="px-4 py-2">
                          <Badge
                            variant={p.isVisible ? "success" : "default"}
                          >
                            {p.isVisible ? "Visible" : "Hidden"}
                          </Badge>
                        </td>
                        <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">
                          {formatDateTime(p.bcDateModified)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center text-muted-foreground"
                      >
                        No synced products yet. Run a catalog sync in Settings.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Sync &amp; Update Jobs</CardTitle>
            <Link
              href="/history"
              className="text-xs text-primary hover:underline"
            >
              History
            </Link>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {data.recentSyncs.length === 0 &&
            data.recentJobs.length === 0 &&
            data.recentImageJobs.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center">
                No operations recorded yet.
              </p>
            ) : (
              <>
                {data.recentSyncs.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-md border border-border p-2.5"
                  >
                    <div>
                      <div className="font-medium">Catalog Sync</div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatNumber(s.productsSynced)} products &middot;{" "}
                        {formatDateTime(s.startedAt)}
                      </div>
                    </div>
                    <Badge
                      variant={
                        s.status === "COMPLETED"
                          ? "success"
                          : s.status === "FAILED"
                            ? "destructive"
                            : "warning"
                      }
                    >
                      {s.status}
                    </Badge>
                  </div>
                ))}
                {data.recentJobs.map((j) => (
                  <div
                    key={j.id}
                    className="flex items-center justify-between rounded-md border border-border p-2.5"
                  >
                    <div>
                      <div className="font-medium">Bulk Product Update</div>
                      <div className="text-[11px] text-muted-foreground">
                        {j.succeededItems}/{j.totalItems} succeeded &middot;{" "}
                        {formatDateTime(j.createdAt)}
                      </div>
                    </div>
                    <Badge
                      variant={
                        j.status === "COMPLETED"
                          ? "success"
                          : j.status === "FAILED" ||
                              j.status === "PARTIAL_FAILURE"
                            ? "destructive"
                            : "warning"
                      }
                    >
                      {j.status}
                    </Badge>
                  </div>
                ))}
                {data.recentImageJobs.map((j) => (
                  <div
                    key={j.id}
                    className="flex items-center justify-between rounded-md border border-border p-2.5"
                  >
                    <div>
                      <div className="font-medium">Bulk Image Import</div>
                      <div className="text-[11px] text-muted-foreground">
                        {j.succeededItems}/{j.totalItems} uploaded &middot;{" "}
                        {formatDateTime(j.createdAt)}
                      </div>
                    </div>
                    <Badge
                      variant={
                        j.status === "COMPLETED"
                          ? "success"
                          : j.status === "FAILED" ||
                              j.status === "PARTIAL_FAILURE"
                            ? "destructive"
                            : "warning"
                      }
                    >
                      {j.status}
                    </Badge>
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
