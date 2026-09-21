import { Link, useRouterState } from "@tanstack/react-router";
import { Download, Keyboard } from "lucide-react";
import { LivemarkMark } from "@/components/studio/logo";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Studio" },
  { to: "/help", label: "Help" },
] as const;

export const UNPACKED_ZIP_URL =
  "https://github.com/JpBongiovanni/Livemark/blob/main/public/livemark-unpacked.zip";

export function AppHeader() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/" className="flex items-center gap-3" aria-label="Livemark home">
            <LivemarkMark className="size-9 shrink-0 text-foreground" />
            <span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
                Chrome extension
              </span>
              <span className="block text-lg font-semibold tracking-tight">Livemark</span>
            </span>
          </Link>
          <nav
            aria-label="Primary"
            className="ml-2 flex items-center gap-1 rounded-md border border-border bg-subtle p-1"
          >
            {NAV.map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-sm px-3 py-1.5 text-sm font-medium transition-colors duration-150",
                    active
                      ? "bg-surface text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden h-9 items-center gap-1.5 rounded-sm border border-border bg-subtle px-3 font-mono text-xs text-muted-foreground sm:inline-flex">
            <Keyboard className="size-3.5" />
            Alt+Shift+S mark
          </span>
          <span className="hidden h-9 items-center gap-1.5 rounded-sm border border-border bg-subtle px-3 font-mono text-xs text-muted-foreground sm:inline-flex">
            <Keyboard className="size-3.5" />
            Alt+Shift+E panel
          </span>
          <a
            href={UNPACKED_ZIP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 text-sm font-medium text-paper underline-offset-4 hover:underline"
          >
            <Download className="size-3.5" />
            Unpacked build
          </a>
        </div>
      </div>
    </header>
  );
}
