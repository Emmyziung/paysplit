"use client";

import Image from "next/image";
import { useId, useState } from "react";

export function BalanceValue({ value }: { value: string }) {
  const [visible, setVisible] = useState(true);
  const id = useId();
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <span id={id}>{visible ? value : <><span aria-hidden="true">₦••••</span><span className="sr-only">Balance hidden</span></>}</span>
      {value !== "—" && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[#dceffc] focus-visible:outline-2 focus-visible:outline-ring"
        aria-label={visible ? "Hide salary balance" : "Show salary balance"} aria-controls={id}
        onClick={() => setVisible(!visible)}>
        <Image src={visible ? "/brand/show-password.svg" : "/brand/eye-off.svg"} width={28} height={28} alt="" />
      </button>}
    </div>
  );
}
