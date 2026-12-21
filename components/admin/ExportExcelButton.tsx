"use client";

import { Download } from "lucide-react";

interface ExportExcelButtonProps {
  onExport: () => void;
  disabled?: boolean;
  label?: string;
  // "sm" sits in a table's filter bar beside the search box and selects;
  // "md" matches the larger header buttons (e.g. the toll sheet's Upload).
  size?: "sm" | "md";
}

// Download-as-Excel button.
export default function ExportExcelButton({ onExport, disabled, label = "Export Excel", size = "sm" }: ExportExcelButtonProps) {
  const sizing = size === "md" ? "gap-2 px-4 py-2.5 text-[11px]" : "gap-1.5 px-3 py-2 text-[10px]";
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onExport();
      }}
      disabled={disabled}
      title={disabled ? "Nothing to export" : "Download the rows shown as an Excel sheet"}
      className={`flex items-center ${sizing} bg-emerald-600 text-white rounded-xl font-bold uppercase tracking-widest hover:bg-emerald-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed`}
    >
      <Download className="w-3.5 h-3.5" />
      {label}
    </button>
  );
}
