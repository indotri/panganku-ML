export const MARKET_TYPES = [
  "Pasar Tradisional Rakyat",
  "Pasar Induk Grosir Regional",
  "Kios Toko Kelontong Permukiman",
  "Ritel Modern & Supermarket",
] as const;

export const WEATHER_SCENARIOS = [
  "Kondisi Normal Stabil",
  "Curah Hujan Tinggi Moderat",
  "Kekeringan Musiman",
  "Banjir Sentra Hortikultura",
] as const;

export const DEMAND_SCENARIOS = [
  "Permintaan Normal Stabil",
  "Penurunan Akhir Bulan",
  "Lonjakan Menjelang Ramadhan/Lebaran",
  "Panik Borong Spekulatif",
] as const;

export const INTERVENTION_SCENARIOS = [
  "Tidak Ada Intervensi Pasar",
  "Gerakan Pangan Murah Serentak",
  "Operasi Pasar Beras SPHP Bulog",
  "Penyaluran Minyakita Subsidi",
] as const;

export interface MarketScenarioState {
  province: string;
  marketType: string;
  weather: string;
  demand: string;
  intervention: string;
}

export const DEFAULT_MARKET_SCENARIO: MarketScenarioState = {
  province: "Jawa Timur",
  marketType: "Pasar Tradisional Rakyat",
  weather: "Kondisi Normal Stabil",
  demand: "Permintaan Normal Stabil",
  intervention: "Tidak Ada Intervensi Pasar",
};
