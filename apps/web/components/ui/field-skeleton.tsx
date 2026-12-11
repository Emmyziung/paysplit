import { SkeletonText } from "./skeleton-text";

export function FieldSkeleton({ label, boxClass = "min-h-11 rounded-lg bg-field", width = 16, value }: {
  label: string; boxClass?: string; width?: number; value?: string;
}) {
  return <div className="min-w-0 space-y-2">
    {label && <p className="text-sm font-medium">{label}</p>}
    <div className={`flex min-w-0 items-center px-3 ${boxClass}`}>{value ?? (width > 0 && <SkeletonText width={width} />)}</div>
  </div>;
}
