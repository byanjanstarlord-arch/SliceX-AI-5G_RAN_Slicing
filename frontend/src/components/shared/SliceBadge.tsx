import React from "react";
import { SLICE_META } from "../../lib/sliceTokens";
import { SliceId } from "../../types/slicex";

export const SliceBadge: React.FC<{ sliceId: SliceId; showMeta?: boolean }> = ({ sliceId, showMeta = false }) => {
  const meta = SLICE_META[sliceId];
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded"
      style={{
        backgroundColor: meta.bgSoft,
        color: meta.color,
        border: `1px solid ${meta.borderSoft}`,
      }}
    >
      <span aria-hidden="true" className="text-[10px] leading-none">
        {meta.shapeSymbol}
      </span>
      <span>{meta.shortName}</span>
      {showMeta && (
        <span className="font-mono-num opacity-80 text-[11px]">
          SST {meta.sst} · 5QI {meta.fiveQi}
        </span>
      )}
    </span>
  );
};
