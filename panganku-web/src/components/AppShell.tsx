"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  ChefHat,
  Database,
  LayoutDashboard,
  Leaf,
  Menu,
  ShieldCheck,
  ShoppingBasket,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  {
    href: "/",
    label: "Beranda",
    shortLabel: "Beranda",
    icon: LayoutDashboard,
  },
  {
    href: "/resep",
    label: "Asisten Resep AI",
    shortLabel: "Resep AI",
    icon: ChefHat,
  },
  {
    href: "/belanja",
    label: "Asisten Belanja",
    shortLabel: "Belanja",
    icon: ShoppingBasket,
  },
  {
    href: "/audit-ml",
    label: "Evaluasi & Audit ML",
    shortLabel: "Audit ML",
    icon: ShieldCheck,
  },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F6F2] text-[#14171A]">
      {/* Top Dark Utility Bar (signature trait from PanganKu reference) */}
      <div className="bg-[#111315] text-[#D4D6DC]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-1.5 text-[11px] tracking-wider uppercase sm:px-6">
          <div className="flex items-center gap-2 font-mono">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span className="truncate">
              PANTAUAN HARGA SEMBAKO INDONESIA &middot; HADOOP HDFS &middot; PYSPARK MLLIB
            </span>
          </div>
          <div className="hidden items-center gap-3 font-mono sm:flex">
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <Database className="h-3 w-3" />
              MONGODB: panganku_db
            </span>
            <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-white/90">
              MODEL ANTI-LEAKAGE
            </span>
          </div>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-[#E6E3DA] bg-[#F7F6F2]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* Brand */}
          <Link href="/" className="group flex items-center gap-2.5 focus:outline-none">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#14171A] text-emerald-400 shadow-sm transition-transform group-hover:scale-105">
              <Leaf className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-editorial text-xl font-semibold tracking-tight text-[#14171A]">
                  PanganKu
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-700 uppercase">
                  Big Data
                </span>
              </div>
              <p className="hidden text-[11px] text-[#6B7078] sm:block">
                Analitik Harga Sembako &amp; Asisten Belanja Ibu Rumah Tangga
              </p>
            </div>
          </Link>

          {/* Desktop Pill Segmented Navigation */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden items-center gap-1 rounded-full border border-[#E2DFD7] bg-[#ECEAE3] p-1 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? "bg-[#18181B] text-white shadow-sm"
                      : "text-[#525760] hover:bg-white/70 hover:text-[#14171A]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right CTA & Mobile Menu Button */}
          <div className="flex items-center gap-2">
            <Link
              href="/resep"
              className="hidden items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 lg:inline-flex"
            >
              <span>Buat Resep AI</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E2DFD7] bg-white text-[#14171A] md:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="border-t border-[#E6E3DA] bg-white px-4 py-3 md:hidden">
            <div className="flex flex-col gap-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                      isActive
                        ? "bg-[#18181B] text-white"
                        : "text-[#474C54] hover:bg-[#F4F3EE]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Page Body */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {children}
      </main>

      {/* Clean Minimal Footer matching PanganKu reference */}
      <footer className="mt-12 border-t border-[#E6E3DA] bg-[#F2F0EA]/70">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-editorial text-lg font-semibold text-[#14171A]">
                  PanganKu
                </span>
                <span className="text-xs text-[#6B7078]">
                  &middot; Analitik Harga Sembako &amp; Risiko Inflasi Pangan
                </span>
              </div>
              <p className="mt-1 text-xs text-[#727780]">
                Didukung data aktual pipeline Big Data Hadoop HDFS, Apache Spark MLlib, dan MongoDB.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-full border border-[#DFDCD2] bg-white px-3.5 py-1.5 text-xs font-medium text-[#474C54] transition-colors hover:border-[#18181B] hover:text-[#14171A]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-6 flex flex-col items-start justify-between gap-2 border-t border-[#E6E3DA] pt-4 font-mono text-[11px] text-[#7D828B] sm:flex-row sm:items-center">
            <span className="inline-flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5 text-emerald-700" />
              Sumber: panganku_db (MongoDB Lokal localhost:27019)
            </span>
            <span>Format Nominal: Rupiah Indonesia (IDR) &middot; Model Produksi Anti-Leakage</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
