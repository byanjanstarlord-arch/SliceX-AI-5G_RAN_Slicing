import { AllocatorName, SliceId } from "../types/slicex";

export const SLICE_META: Record<
  SliceId,
  {
    label: string;
    shortName: string;
    color: string;
    bgSoft: string;
    borderSoft: string;
    shapeSymbol: string;
    sst: number;
    fiveQi: number;
    priority: number;
    targetDelayMs: number;
    maxDelayMs: number;
  }
> = {
  URLLC: {
    label: "URLLC · Emergency",
    shortName: "URLLC",
    color: "#e5484d",
    bgSoft: "rgba(229, 72, 77, 0.14)",
    borderSoft: "rgba(229, 72, 77, 0.42)",
    shapeSymbol: "▲",
    sst: 2,
    fiveQi: 82,
    priority: 1,
    targetDelayMs: 5,
    maxDelayMs: 10,
  },
  eMBB: {
    label: "eMBB · Broadband",
    shortName: "eMBB",
    color: "#3b82f6",
    bgSoft: "rgba(59, 130, 246, 0.14)",
    borderSoft: "rgba(59, 130, 246, 0.42)",
    shapeSymbol: "■",
    sst: 1,
    fiveQi: 6,
    priority: 2,
    targetDelayMs: 30,
    maxDelayMs: 80,
  },
  mMTC: {
    label: "mMTC · Massive IoT",
    shortName: "mMTC",
    color: "#22c55e",
    bgSoft: "rgba(34, 197, 94, 0.14)",
    borderSoft: "rgba(34, 197, 94, 0.42)",
    shapeSymbol: "●",
    sst: 3,
    fiveQi: 9,
    priority: 3,
    targetDelayMs: 100,
    maxDelayMs: 300,
  },
};

export const ALLOCATOR_LABELS: Record<AllocatorName, string> = {
  static: "Static (25/60/15)",
  dynamic: "Dynamic (Reactive)",
  slicex_ai: "SliceX AI (LP + Safety)",
};
