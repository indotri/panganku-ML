import { Suspense } from "react";
import ShoppingAssistant from "@/components/ShoppingAssistant";
import { KpiGridSkeleton, PanelSkeleton } from "@/components/StatusComponents";

export default function BelanjaPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-6">
          <PanelSkeleton height="h-52" />
          <KpiGridSkeleton count={3} />
          <PanelSkeleton height="h-80" />
        </div>
      }
    >
      <ShoppingAssistant />
    </Suspense>
  );
}
