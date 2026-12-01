"use client";

import { ErrorView } from "@/components/common/error-view";

export default function SegmentError(props: { error: unknown; retry: () => void }) {
  return <ErrorView {...props} />;
}
