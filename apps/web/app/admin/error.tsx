"use client";

import { Button } from "../../components/ui/button";

export default function AdminError({ reset }: { reset: () => void }) {
  return <main className="grid justify-items-start gap-4 p-6">
    <h1 className="text-xl font-semibold">Admin data is temporarily unavailable</h1>
    <Button type="button" variant="outline" onClick={reset}>Try again</Button>
  </main>;
}
