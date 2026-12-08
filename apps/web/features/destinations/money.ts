export function minorFromDecimal(input: string): string | undefined {
  const match = /^(\d{1,19})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return undefined;
  return (BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"))).toString();
}

export function decimalFromMinor(value: string) {
  const digits = value.padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function formatNaira(value: string) {
  const [whole, fraction] = decimalFromMinor(value).split(".");
  return `₦${BigInt(whole).toLocaleString("en-NG")}${fraction === "00" ? "" : `.${fraction}`}`;
}
