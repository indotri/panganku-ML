"use client";

import { CloudSun, MapPin, Sparkles, Store, TrendingUp } from "lucide-react";
import {
  DEMAND_SCENARIOS,
  INTERVENTION_SCENARIOS,
  MARKET_TYPES,
  WEATHER_SCENARIOS,
  type MarketScenarioState,
} from "@/lib/scenarios";

export default function MarketScenarioBar({
  value,
  provinces,
  onChange,
}: {
  value: MarketScenarioState;
  provinces: string[];
  onChange: (next: MarketScenarioState) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {/* 1. Provinsi Belanja */}
      <div>
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#474C54]">
          <MapPin className="h-3.5 w-3.5 text-blue-600" />
          <span>Provinsi Belanja:</span>
        </label>
        <select
          aria-label="Provinsi Belanja"
          value={value.province}
          onChange={(e) => onChange({ ...value, province: e.target.value })}
          className="mt-1.5 w-full rounded-full border border-[#DFDCD2] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] shadow-2xs transition-colors hover:border-[#BDB8AA] focus:border-emerald-600 focus:outline-none"
        >
          {provinces.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      {/* 2. Tipe Pasar */}
      <div>
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#474C54]">
          <Store className="h-3.5 w-3.5 text-emerald-600" />
          <span>Tipe Pasar:</span>
        </label>
        <select
          aria-label="Tipe Pasar"
          value={value.marketType}
          onChange={(e) => onChange({ ...value, marketType: e.target.value })}
          className="mt-1.5 w-full rounded-full border border-[#DFDCD2] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] shadow-2xs transition-colors hover:border-[#BDB8AA] focus:border-emerald-600 focus:outline-none"
        >
          {MARKET_TYPES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      {/* 3. Skenario Cuaca */}
      <div>
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#474C54]">
          <CloudSun className="h-3.5 w-3.5 text-sky-600" />
          <span>Skenario Cuaca:</span>
        </label>
        <select
          aria-label="Skenario Cuaca"
          value={value.weather}
          onChange={(e) => onChange({ ...value, weather: e.target.value })}
          className="mt-1.5 w-full rounded-full border border-[#DFDCD2] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] shadow-2xs transition-colors hover:border-[#BDB8AA] focus:border-emerald-600 focus:outline-none"
        >
          {WEATHER_SCENARIOS.map((w) => (
            <option key={w} value={w}>
              {w}
            </option>
          ))}
        </select>
      </div>

      {/* 4. Intensitas Permintaan */}
      <div>
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#474C54]">
          <TrendingUp className="h-3.5 w-3.5 text-amber-600" />
          <span>Intensitas Permintaan:</span>
        </label>
        <select
          aria-label="Intensitas Permintaan"
          value={value.demand}
          onChange={(e) => onChange({ ...value, demand: e.target.value })}
          className="mt-1.5 w-full rounded-full border border-[#DFDCD2] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] shadow-2xs transition-colors hover:border-[#BDB8AA] focus:border-emerald-600 focus:outline-none"
        >
          {DEMAND_SCENARIOS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      {/* 5. Intervensi Pemerintah */}
      <div>
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#474C54]">
          <Sparkles className="h-3.5 w-3.5 text-teal-600" />
          <span>Intervensi Pemerintah:</span>
        </label>
        <select
          aria-label="Intervensi Pemerintah"
          value={value.intervention}
          onChange={(e) => onChange({ ...value, intervention: e.target.value })}
          className="mt-1.5 w-full rounded-full border border-[#DFDCD2] bg-white px-3.5 py-2 text-xs font-medium text-[#14171A] shadow-2xs transition-colors hover:border-[#BDB8AA] focus:border-emerald-600 focus:outline-none"
        >
          {INTERVENTION_SCENARIOS.map((iv) => (
            <option key={iv} value={iv}>
              {iv}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
