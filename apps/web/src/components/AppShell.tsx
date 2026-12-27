"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Blocks,
  BookOpen,
  Cpu,
  Globe,
  LayoutGrid,
  Menu,
  MonitorSmartphone,
  Plug,
  Rocket,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const { lang, setLang, t } = useI18n();
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .health()
      .then(() => {
        if (active) setApiOnline(true);
      })
      .catch(() => {
        if (active) setApiOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const navItems = [
    {
      href: "/",
      label: t("Control Center", "Control Center"),
      icon: LayoutGrid,
      active: pathname === "/" || pathname.startsWith("/projects"),
    },
    {
      href: "/emulator",
      label: t("Device Lab", "Device Lab"),
      icon: MonitorSmartphone,
      active: pathname.startsWith("/emulator"),
    },
    {
      href: "/integrations",
      label: t("Git Plugins", "Git Plugins"),
      icon: Plug,
      active: pathname.startsWith("/integrations"),
    },
    {
      href: "/guide",
      label: t("Panduan Runner & Store", "Runner & Store Guide"),
      icon: BookOpen,
      active: pathname === "/guide",
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF6EE]">
      {/* Top Neobrutalist Header Bar */}
      <header className="sticky top-0 z-40 bg-[#FFFFFF] border-b-[3px] border-[#111111]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <Link
            href="/"
            id="brand-home-link"
            className="flex items-center gap-3 group"
          >
            <div className="w-10 h-10 bg-[#FFE500] border-[2.5px] border-[#111111] shadow-[3px_3px_0px_#111111] flex items-center justify-center group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 transition-transform">
              <Blocks className="w-6 h-6 text-[#111111] stroke-[2.5]" />
            </div>
            <div>
              <div className="font-display font-bold text-xl leading-none tracking-tight text-[#111111]">
                SHIPBRICK
              </div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-[#4B4842] mt-0.5">
                FLUTTER · KOTLIN · JAVA · PLAY &amp; APP STORE
              </div>
            </div>
          </Link>

          {/* Center Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-2.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`brutal-btn px-3.5 py-2 text-sm font-bold flex items-center gap-2 ${
                    item.active
                      ? "bg-[#FFE500] text-[#111111]"
                      : "bg-[#FFFFFF] text-[#111111] hover:bg-[#F1EADC]"
                  }`}
                >
                  <Icon className="w-4 h-4 stroke-[2.5]" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Right Language Switcher & Engine Status Stamp */}
          <div className="flex items-center gap-2">
            {/* Bilingual Toggle (ID Default / EN) */}
            <div
              role="group"
              aria-label="Language Switcher"
              className="flex items-center border-[2px] border-[#111111] shadow-[2px_2px_0px_#111111] bg-[#FFFFFF] overflow-hidden font-mono text-[11px] font-bold"
            >
              <span className="px-1.5 py-1.5 bg-[#FAF6EE] border-r-[1.5px] border-[#111111] hidden sm:inline-flex items-center">
                <Globe className="w-3.5 h-3.5" />
              </span>
              <button
                type="button"
                id="lang-id-btn"
                onClick={() => setLang("id")}
                className={`px-2 py-1.5 transition-colors ${
                  lang === "id"
                    ? "bg-[#FFE500] text-[#111111]"
                    : "bg-[#FFFFFF] text-[#4B4842] hover:bg-[#F1EADC]"
                }`}
              >
                ID
              </button>
              <button
                type="button"
                id="lang-en-btn"
                onClick={() => setLang("en")}
                className={`px-2 py-1.5 border-l-[1.5px] border-[#111111] transition-colors ${
                  lang === "en"
                    ? "bg-[#4CC9F0] text-[#111111]"
                    : "bg-[#FFFFFF] text-[#4B4842] hover:bg-[#F1EADC]"
                }`}
              >
                EN
              </button>
            </div>

            <div
              className={`hidden sm:flex items-center gap-2 px-3 py-1.5 border-[2px] border-[#111111] shadow-[2px_2px_0px_#111111] font-mono text-xs font-bold ${
                apiOnline === true
                  ? "bg-[#42E695] text-[#111111]"
                  : apiOnline === false
                    ? "bg-[#FF5C5C] text-[#FFFFFF]"
                    : "bg-[#F1EADC] text-[#111111]"
              }`}
            >
              <Cpu className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>
                {apiOnline === true
                  ? "HONO + POSTGRES: ONLINE"
                  : apiOnline === false
                    ? "API OFFLINE"
                    : t("MEMERIKSA API...", "CHECKING API...")}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle Menu"
              className="md:hidden brutal-btn bg-[#FFE500] p-2"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t-[2.5px] border-[#111111] bg-[#FAF6EE] px-4 py-3 flex flex-col gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`brutal-btn px-3.5 py-2.5 text-sm font-bold flex items-center gap-2 ${
                    item.active ? "bg-[#FFE500]" : "bg-[#FFFFFF]"
                  }`}
                >
                  <Icon className="w-4 h-4 stroke-[2.5]" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-7">
        {children}
      </main>

      {/* Compact Neobrutalist Footer */}
      <footer className="border-t-[3px] border-[#111111] bg-[#FFFFFF] mt-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-mono">
          <div className="flex items-center gap-2 font-bold">
            <Rocket className="w-4 h-4" />
            <span>SHIPBRICK CI/CD — NEXT.JS 16 · HONO.JS · POSTGRESQL · GITLAB + FASTLANE</span>
          </div>
          <div className="text-[#4B4842]">
            {t(
              "Signing Vault Enkripsi AES-256-GCM · Local & Docker Self-Hosted",
              "AES-256-GCM Encrypted Signing Vault · Local & Docker Self-Hosted"
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
