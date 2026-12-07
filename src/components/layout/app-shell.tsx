"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Table2,
  Images,
  UploadCloud,
  Ruler,
  History,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Store,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";
import { Button } from "@/components/ui/button";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/editor", label: "Product Editor", icon: Table2 },
  { href: "/images", label: "Image Manager", icon: Images },
  { href: "/bulk-import", label: "Bulk Image Import", icon: UploadCloud },
  { href: "/size-sync", label: "Product Size Sync", icon: Ruler },
  { href: "/history", label: "Update History", icon: History },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      {/* Sidebar */}
      <aside
        className={cn(
          "flex flex-col border-r border-border bg-surface transition-all duration-150 shrink-0",
          collapsed ? "w-14" : "w-56"
        )}
      >
        {/* Brand Header */}
        <div className="flex h-12 items-center justify-between border-b border-border px-3">
          {!collapsed && (
            <Link href="/" className="flex items-center gap-2 overflow-hidden">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground font-bold text-xs">
                GN
              </div>
              <div className="flex flex-col leading-none truncate">
                <span className="text-xs font-semibold tracking-tight truncate">
                  Genesis Manager
                </span>
                <span className="text-[10px] text-muted-foreground truncate">
                  BigCommerce PIM
                </span>
              </div>
            </Link>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-3.5 w-3.5" />
            ) : (
              <PanelLeftClose className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-0.5 p-2 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-xs font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                  collapsed && "justify-center px-0"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {/* Footer Store Badge */}
        <div className="border-t border-border p-2">
          <Link
            href="/settings"
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] text-muted-foreground hover:bg-surface-muted hover:text-foreground transition-colors",
              collapsed && "justify-center px-0"
            )}
            title="Genesis Nutrition Store Settings"
          >
            <Store className="h-3.5 w-3.5 shrink-0 text-primary" />
            {!collapsed && (
              <span className="truncate font-medium">Genesis Nutrition</span>
            )}
          </Link>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top Bar */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-surface px-4">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground">
              {NAV_ITEMS.find((i) =>
                i.href === "/" ? pathname === "/" : pathname.startsWith(i.href)
              )?.label ?? "Genesis Product Manager"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}
