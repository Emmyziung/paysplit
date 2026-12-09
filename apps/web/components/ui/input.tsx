import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input data-slot="input" className={cn(
    "min-h-12 w-full min-w-0 rounded-lg px-3 py-2 text-base text-foreground placeholder:text-muted-foreground disabled:opacity-55",
    className,
  )} {...props} />;
}
