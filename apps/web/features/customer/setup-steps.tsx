import Image from "next/image";

const steps = [
  { title: "Profile and identity verification", details: "Set up your profile and verify your identity." },
  { title: "Setup checklist", details: "Set up your salary account, destinations, and split rules." },
];

export function SetupSteps() {
  return (
    <ol className="grid gap-4 sm:grid-cols-2">
      {steps.map(({ title, details }, index) => (
        <li key={title} className="rounded-[20px] border border-[#e4e4e4] bg-background p-5">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
            <Image src="/brand/step-star.svg" alt="" width={14} height={14} /> Step {index + 1}
          </span>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{details}</p>
        </li>
      ))}
    </ol>
  );
}
