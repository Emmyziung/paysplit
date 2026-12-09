import Image from "next/image";
import styles from "./brand-loader.module.css";

export function BrandLoader({ label, inline = false }: { label: string; inline?: boolean }) {
  const size = inline ? 18 : 36;
  return (
    <span className={inline ? styles.inline : styles.panel} role="status">
      <Image className={styles.mark} src="/landing/brand-mark.svg" alt="" width={size} height={size} />
      <span className={inline ? "sr-only" : styles.label}>{label}</span>
    </span>
  );
}
