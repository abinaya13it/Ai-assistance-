
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { hasAnyPermission, hasPermission } from "@/lib/auth";
import { useEffect, useState } from "react";

export function Navbar() {
  const pathname = usePathname();

  const {
    isLoggedIn,
    user,
    logout,
    canBootstrapAdmin,
    bootstrapAdmin,
  } = useAuth();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);

    window.addEventListener("scroll", onScroll, { passive: true });

    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isActive = (path: string) => pathname === path;

  // Smooth navigation for landing page sections
  const handleSectionNavigation = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    if (!href.startsWith("/#")) return;

    const id = href.substring(2);

    if (pathname === "/") {
      const target = document.getElementById(id);

      if (target) {
        e.preventDefault();

        target.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });

        window.history.replaceState(null, "", `/#${id}`);
        setMobileOpen(false);
      }
    }
  };

  const initial = user?.name?.charAt(0).toUpperCase() ?? "U";
  const firstName = user?.name?.split(" ")[0] ?? "there";
  const alertsCount = user?.securityAlertsCount || 0;

  const navLinks = isLoggedIn
    ? [
        ...(hasAnyPermission(user, [
          "interview:create",
          "placement:read_own",
        ])
          ? [{ href: "/dashboard", label: "Dashboard", icon: "⚡" }]
          : []),

        ...(hasPermission(user, "arena:play")
          ? [{ href: "/arena", label: "Arena", icon: "🏆" }]
          : []),

        ...(hasPermission(user, "recruiter:create")
          ? [{ href: "/recruiter", label: "Recruiter", icon: "💼" }]
          : []),

        ...(hasAnyPermission(user, [
          "mentor:students_read",
          "mentor:feedback_write",
          "interview:read_all",
        ])
          ? [{ href: "/mentor", label: "Mentor Portal", icon: "🎓" }]
          : []),

        ...(hasAnyPermission(user, [
          "admin:users_manage",
          "admin:activity_read",
          "admin:settings_manage",
        ])
          ? [{ href: "/admin", label: "Admin Console", icon: "🛠️" }]
          : []),

        ...(hasPermission(user, "security:manage_own")
          ? [
              {
                href: "/security",
                label:
                  alertsCount > 0
                    ? `Security (${alertsCount})`
                    : "Security",
                icon: "🔐",
              },
            ]
          : []),
      ]
    : [
        { href: "/#features", label: "Features", icon: "✨" },
        { href: "/#how-it-works", label: "How It Works", icon: "🔍" },
        { href: "/#domains", label: "Domains", icon: "🧩" },
      ];

  return (
    <nav
      className={`sticky top-0 z-50 w-full transition-all duration-300 ${
        scrolled
          ? "bg-background/80 backdrop-blur-xl border-b border-border/60 shadow-sm"
          : "bg-transparent border-b border-transparent"
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">

          {/* Logo */}
          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 group shrink-0"
          >
            <div className="relative w-9 h-9">
              <div className="absolute inset-0 bg-gradient-to-br from-primary to-accent rounded-xl rotate-6 opacity-40 group-hover:rotate-12 transition-transform duration-300" />

              <div className="relative w-9 h-9 bg-gradient-to-br from-primary to-accent rounded-xl flex items-center justify-center shadow-md">
                <span className="text-white font-black text-sm tracking-tight">
                  AI
                </span>
              </div>
            </div>

            <div className="flex flex-col leading-none">
              <span className="text-base font-black bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent tracking-tight">
                MockInterview
              </span>

              <span className="text-[10px] text-muted-foreground font-medium tracking-widest uppercase">
                AI Powered
              </span>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex items-center gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={(e) =>
                  handleSectionNavigation(e, link.href)
                }
                className={`relative px-3.5 py-2 text-sm font-medium rounded-full transition-all duration-200 whitespace-nowrap ${
                  isActive(link.href)
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="text-xs">{link.icon}</span>
                  {link.label}
                </span>
              </Link>
            ))}
          </div>

          {/* Desktop Authentication */}
          <div className="hidden lg:flex items-center gap-2">
            {isLoggedIn ? (
              <>
                {canBootstrapAdmin && (
                  <Button
                    onClick={() => void bootstrapAdmin()}
                    variant="outline"
                    size="sm"
                    className="rounded-full text-xs border-primary/40 text-primary hover:bg-primary/10"
                  >
                    Claim First Admin
                  </Button>
                )}

                <div className="flex items-center gap-2 bg-muted/50 border border-border/60 rounded-full pl-1.5 pr-3 py-1">
                  <div className="w-6 h-6 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0">
                    <span className="text-white text-[10px] font-black">
                      {initial}
                    </span>
                  </div>

                  <span className="text-sm text-muted-foreground font-medium">
                    <span className="text-foreground font-semibold">
                      {firstName}
                    </span>
                  </span>

                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                    {user?.role || "student"}
                  </span>
                </div>

                <Button
                  onClick={() => void logout()}
                  variant="outline"
                  size="sm"
                  className="rounded-full border-border/60 hover:border-destructive/50 hover:text-destructive hover:bg-destructive/5 transition-colors"
                >
                  Logout
                </Button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className={`px-3.5 py-2 text-sm font-medium rounded-full transition-colors ${
                    isActive("/login")
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Login
                </Link>

                <Link
                  href="/register"
                  className="px-4 py-2 text-sm rounded-full bg-gradient-to-r from-primary to-accent hover:opacity-90 text-white shadow-md transition-all duration-200 font-semibold"
                >
                  Get Started →
                </Link>
              </>
            )}
          </div>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden relative w-10 h-10 flex flex-col items-center justify-center gap-1.5 rounded-xl hover:bg-muted/50 transition-colors"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
          >
            <span
              className={`block h-0.5 w-5 bg-foreground rounded-full transition-all duration-300 origin-center ${
                mobileOpen ? "rotate-45 translate-y-2" : ""
              }`}
            />

            <span
              className={`block h-0.5 w-5 bg-foreground rounded-full transition-all duration-300 ${
                mobileOpen ? "opacity-0 scale-x-0" : ""
              }`}
            />

            <span
              className={`block h-0.5 w-5 bg-foreground rounded-full transition-all duration-300 origin-center ${
                mobileOpen ? "-rotate-45 -translate-y-2" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {/* Mobile Navigation */}
      <div
        id="mobile-nav-menu"
        className={`lg:hidden overflow-hidden transition-all duration-300 ease-in-out ${
          mobileOpen
            ? "max-h-[calc(100dvh-4rem)] opacity-100 overflow-y-auto"
            : "max-h-0 opacity-0"
        }`}
      >
        <div className="bg-background/95 backdrop-blur-xl border-t border-border/50 px-4 py-4 space-y-1">

          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={(e) =>
                handleSectionNavigation(e, link.href)
              }
              className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-colors ${
                isActive(link.href)
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              }`}
            >
              <span className="text-lg">{link.icon}</span>
              <span className="font-medium">{link.label}</span>
            </Link>
          ))}

          <div className="h-px bg-border/50 my-3" />

          {isLoggedIn ? (
            <div className="space-y-2">

              <div className="flex items-center gap-3 px-4 py-2">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0">
                  <span className="text-white text-sm font-black">
                    {initial}
                  </span>
                </div>

                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">
                    {user?.name ?? "Welcome back"}{" "}
                    <span className="text-[10px] uppercase text-primary font-bold">
                      ({user?.role || "student"})
                    </span>
                  </p>

                  <p className="text-xs text-muted-foreground truncate">
                    {user?.email ?? ""}
                  </p>
                </div>
              </div>

              {canBootstrapAdmin && (
                <Button
                  onClick={() => {
                    setMobileOpen(false);
                    void bootstrapAdmin();
                  }}
                  variant="outline"
                  className="w-full rounded-xl border-primary/40 text-primary"
                >
                  Claim First Admin
                </Button>
              )}

              <Button
                onClick={() => {
                  setMobileOpen(false);
                  void logout();
                }}
                variant="outline"
                className="w-full rounded-xl border-border/60 hover:border-destructive/50 hover:text-destructive hover:bg-destructive/5"
              >
                Logout
              </Button>
            </div>
          ) : (
            <div className="space-y-2 pt-1">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="block w-full text-center py-2.5 px-4 rounded-xl border border-border text-sm font-medium"
              >
                Login
              </Link>

              <Link
                href="/register"
                onClick={() => setMobileOpen(false)}
                className="block w-full text-center py-2.5 px-4 rounded-xl bg-gradient-to-r from-primary to-accent text-white text-sm font-semibold"
              >
                Get Started Free →
              </Link>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
