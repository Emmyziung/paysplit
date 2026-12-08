import Image from "next/image";

const steps = [
  { title: "Profile & Identity Verification", details: "Biometric liveness" },
  { title: "Setup Checklist", details: "Income, vaults & rules" },
];

export function SetupSteps() {
  return (
    <ol className="grid gap-4 sm:grid-cols-2">
      {steps.map(({ title, details }, index) => (
        <li key={title} className="min-h-[128px] rounded-[20px] border border-[#e4e4e4] bg-background px-[23px] py-[15px]">
          <span className="mb-3 inline-flex min-h-8 items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs tracking-wide text-muted-foreground">
            <Image src="/brand/step-star.svg" alt="" width={14} height={14} /> Step {index + 1}
          </span>
          <h2 className="text-lg leading-6 font-semibold text-[#121212]">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{details}</p>
        </li>
      ))}
    </ol>
  );
}
