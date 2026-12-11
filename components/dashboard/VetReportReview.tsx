"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { DecisionControls } from "@/components/approvals/DecisionControls";
import type { VetReport } from "@/lib/data/mock/vet-reports";

export function VetReportReview({ report, canReview }: { report: VetReport; canReview: boolean }) {
  const decided = report.status === "Approved" || report.status === "Rejected";

  return (
    <div>
      <div className="flex items-center gap-3 mb-1">
        <h2 className="text-xl font-extrabold">{report.code}</h2>
        <StatusBadge status={report.status} />
      </div>
      <p className="text-sm text-ink-soft mb-7">
        <Link href={`/dashboard/livestock/${report.animalId}`} className="font-semibold text-green">{report.animalTag}</Link>
        {" "}· Submitted by {report.submittedBy} · {report.visitDate}
      </p>

      <div className="bg-white border border-border rounded-md p-5 mb-6 space-y-5">
        <div>
          <span className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">Reason for Visit</span>
          <p className="text-sm mt-1">{report.reason}</p>
        </div>
        <div>
          <span className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">Findings</span>
          <p className="text-sm mt-1">{report.findings}</p>
        </div>
        <div>
          <span className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">Diagnosis</span>
          <p className="text-sm mt-1">{report.diagnosis}</p>
        </div>
        <div>
          <span className="text-[11px] font-bold text-ink-soft uppercase tracking-wide">Treatment Plan</span>
          <p className="text-sm mt-1">{report.treatmentPlan}</p>
        </div>
      </div>

      {report.reviewedBy && (
        <p className="text-xs text-ink-soft mb-2">Reviewed by {report.reviewedBy} on {report.reviewedAt}</p>
      )}
      {report.reviewNote && (
        <p className="text-sm mb-6 bg-[#FFF4E0] border border-[#F0D9A8] rounded-md px-4 py-3 whitespace-pre-wrap"><span className="font-bold">Reviewer&apos;s note: </span>{report.reviewNote}</p>
      )}

      {decided ? (
        <Link href="/dashboard/veterinary" className="link-arrow">Back to All Reports <ArrowRight /></Link>
      ) : canReview && report.status !== "Changes Requested" ? (
        <DecisionControls entityType="vet_report" entityId={report.id} />
      ) : (
        // The professional who submitted a report can't decide on it (the database refuses too).
        <p className="text-sm text-ink-soft">
          {report.status === "Changes Requested"
            ? "Sent back for changes. It returns to the queue once the veterinarian resubmits."
            : "Waiting for someone with permission to review this report."}
        </p>
      )}
    </div>
  );
}
