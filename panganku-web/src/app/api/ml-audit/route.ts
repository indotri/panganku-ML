import { NextResponse } from "next/server";
import { formatMongoError, getDatabase } from "@/lib/mongodb";
import type {
  ConfusionMatrixCell,
  FeatureImportance,
  LeakageAuditRow,
  MlAuditResponse,
  ModelBenchmark,
} from "@/lib/types";

export async function GET() {
  try {
    const db = await getDatabase();

    const [
      modelBenchmark,
      modelBenchmarkClean,
      featureImportanceClean,
      leakageAuditReport,
      confusionMatrix,
    ] = await Promise.all([
      db.collection<ModelBenchmark>("model_benchmark").find({}, { projection: { _id: 0 } }).toArray(),
      db.collection<ModelBenchmark>("model_benchmark_clean").find({}, { projection: { _id: 0 } }).toArray(),
      db
        .collection<FeatureImportance>("feature_importance_clean")
        .find({}, { projection: { _id: 0 } })
        .sort({ importance_pct: -1 })
        .toArray(),
      db.collection<LeakageAuditRow>("leakage_audit_report").find({}, { projection: { _id: 0 } }).toArray(),
      db.collection<ConfusionMatrixCell>("confusion_matrix").find({}, { projection: { _id: 0 } }).toArray(),
    ]);

    const payload: MlAuditResponse = {
      model_benchmark: modelBenchmark,
      model_benchmark_clean: modelBenchmarkClean,
      feature_importance_clean: featureImportanceClean,
      leakage_audit_report: leakageAuditReport,
      confusion_matrix: confusionMatrix,
    };

    return NextResponse.json(payload);
  } catch (error) {
    const formatted = formatMongoError(error);
    return NextResponse.json(formatted, { status: 503 });
  }
}
