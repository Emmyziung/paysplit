import Image from "next/image";

const rayAngles = [0, 52.61, 105.22, 157.84, -149.55, -96.94, -44.33];

export function WelcomeArt({ compact = false }: { compact?: boolean }) {
  return (
    <div aria-hidden="true" className={compact ? "relative isolate h-28 w-full overflow-hidden sm:h-36" : "relative isolate h-[230px] w-full overflow-hidden sm:h-[269px]"}>
      <div className={compact ? "absolute inset-0 scale-50" : "absolute inset-0"}>
        {rayAngles.map((angle, index) => (
          <div key={angle} className="absolute top-[59%] left-1/2 size-[609px] -translate-1/2" style={{ rotate: `${angle}deg` }}>
            <Image src={`/brand/welcome-ray-${index + 1}.svg`} alt="" width={248} height={177}
              className="absolute top-[35.52%] left-[59.23%] max-w-none" />
          </div>
        ))}
        <div className="absolute top-[59%] left-1/2 grid size-[116px] -translate-1/2 place-items-center rounded-full bg-linear-to-b from-black to-[#33a7f5] sm:size-[143px]">
          <Image src="/brand/welcome-check.svg" alt="" width={80} height={60} />
        </div>
      </div>
    </div>
  );
}
