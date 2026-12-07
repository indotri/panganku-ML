export interface RiskTierSummary {
  inflation_spike_risk_tier: string;
  total_records: number;
  avg_price_idr: number;
  min_price_idr: number;
  max_price_idr: number;
}

export interface ModelBenchmark {
  task: "regression" | "classification";
  algorithm: string;
  rmse_idr?: number;
  mae_idr?: number;
  r2_score?: number;
  accuracy?: number;
  f1_score?: number;
  weighted_precision?: number;
  weighted_recall?: number;
  is_winner: boolean;
  evaluated_at_utc?: string;
}

export interface FeatureImportance {
  task: "regression" | "classification";
  feature_name: string;
  importance_score: number;
  importance_pct: number;
  evaluated_at_utc?: string;
}

export interface LeakageAuditRow {
  column_name: string;
  data_type: string;
  corr_with_price: number | null;
  status: string;
  audited_at_utc?: string;
}

export interface ConfusionMatrixCell {
  actual_tier: string;
  predicted_risk_tier: string;
  jumlah: number;
  model: string;
  evaluated_at_utc?: string;
}

export interface ShoppingRecommendationDoc {
  commodity_record_id?: string;
  commodity_name?: string;
  province?: string;
  market_type?: string;
  actual_price_idr: number;
  predicted_price_idr: number;
  actual_risk_tier: string;
  predicted_risk_tier: string;
  saran_belanja: string;
  simulated_at_utc?: string;
}

export interface SamplePredictionDoc {
  commodity_name: string;
  province?: string;
  market_type?: string;
  current_retail_price_idr: number;
  predicted_price_idr: number;
  inflation_spike_risk_tier: string;
  predicted_risk_tier: string;
}

export interface UnifiedShoppingItem {
  id: string;
  source: "shopping_recommendations" | "sample_predictions";
  commodity_name: string;
  record_code?: string;
  province: string;
  market_type: string;
  actual_price_idr: number;
  predicted_price_idr: number;
  price_diff_pct: number;
  actual_risk_tier: string;
  predicted_risk_tier: string;
  tier_number: 1 | 2 | 3 | 4;
  saran_belanja: string;
  unit_label: string;
}

export interface HighRiskHighlight {
  commodity_name: string;
  province: string;
  market_type: string;
  predicted_price_idr: number;
  current_retail_price_idr: number;
  predicted_risk_tier: string;
  saran_belanja: string;
}

export interface ProvinceCommodityPoint {
  commodity_name: string;
  market_type: string;
  current_retail_price_idr: number;
  predicted_price_idr: number;
  min_predicted_price_idr?: number;
  max_predicted_price_idr?: number;
  record_count?: number;
  predicted_risk_tier: string;
  tier_number: 1 | 2 | 3 | 4;
}

export interface ProvinceMapSummary {
  province: string;
  sample_count: number;
  avg_price_idr: number;
  min_price_idr: number;
  max_price_idr: number;
  max_tier_number: 1 | 2 | 3 | 4;
  avg_tier_number: number;
  dominant_risk_tier: string;
  commodities: ProvinceCommodityPoint[];
}

export interface OverviewResponse {
  total_records: number;
  risk_tier_summary: RiskTierSummary[];
  regression_winner: ModelBenchmark | null;
  classification_winner: ModelBenchmark | null;
  tier4_avg_price_idr: number;
  tier4_total_records: number;
  high_risk_alerts: HighRiskHighlight[];
  province_map: ProvinceMapSummary[];
  available_commodities: string[];
  last_evaluated_utc: string | null;
}

export interface RecommendationsResponse {
  shopping_recommendations: ShoppingRecommendationDoc[];
  sample_predictions: SamplePredictionDoc[];
  items: UnifiedShoppingItem[];
  summary: {
    total_items: number;
    total_recommendations: number;
    total_samples: number;
    tier_counts: Record<string, number>;
    provinces: string[];
  };
}

export interface MlAuditResponse {
  model_benchmark: ModelBenchmark[];
  model_benchmark_clean: ModelBenchmark[];
  feature_importance_clean: FeatureImportance[];
  leakage_audit_report: LeakageAuditRow[];
  confusion_matrix: ConfusionMatrixCell[];
}

export interface CartItemInput {
  id: string;
  commodity_name: string;
  province: string;
  market_type: string;
  predicted_price_idr: number;
  predicted_risk_tier: string;
  quantity: number;
  unit_label: string;
}

export interface RecipeSuggestionResponse {
  mode: "gemini" | "fallback";
  headline: string;
  summary: string;
  estimated_total_idr: number;
  budget_idr: number | null;
  budget_status: "hemat" | "pas" | "melebihi" | "tanpa_budget";
  menu_ideas: {
    title: string;
    description: string;
    key_ingredients: string[];
    estimated_portion: string;
  }[];
  saving_tips: string[];
  high_risk_substitutions: {
    commodity: string;
    tier: string;
    alternative: string;
  }[];
  gemini_notice?: string;
}
