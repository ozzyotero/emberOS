import { Badge } from "@/components/ui/badge";
import { OUTCOME_LABEL, type SampleOutcome } from "@/lib/samples";

export function SampleOutcomeBadge({ outcome, overdue }: { outcome: SampleOutcome; overdue?: boolean }) {
  if (outcome === "PENDING" && overdue) {
    return <Badge variant="warning" className="text-[10px]">Follow-up overdue</Badge>;
  }
  const variant =
    outcome === "ORDERED" ? "success" : outcome === "DECLINED" ? "destructive" : outcome === "NO_REPLY" ? "outline" : "gold";
  return (
    <Badge variant={variant} className="text-[10px]">
      {OUTCOME_LABEL[outcome]}
    </Badge>
  );
}
