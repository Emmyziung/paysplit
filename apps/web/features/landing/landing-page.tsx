import "@fontsource-variable/arimo";
import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-500.css";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { NavigationLink } from "../../components/ui/navigation-link";
import styles from "./landing-page.module.css";

const landingAssets = "/landing";

function AccountLink({ href, className, interactive, children }: {
  href: "/sign-in" | "/sign-up";
  className: string;
  interactive: boolean;
  children: ReactNode;
}) {
  return interactive ? <Link href={href} className={className}>{children}</Link> : <span className={className}>{children}</span>;
}

function StoreBadges() {
  return (
    <div className={styles.stores}>
      <div className={`${styles.store} ${styles.appleStore}`}>
        <Image src={`${landingAssets}/apple.svg`} width={24} height={28} alt="" className={styles.appleIcon} />
        <span><small>Download on the</small><strong>App Store</strong></span>
      </div>
      <div className={`${styles.store} ${styles.playStore}`}>
        <Image src={`${landingAssets}/google-play.svg`} width={22} height={24} alt="" className={styles.playIcon} />
        <span><small>Download on the</small><strong>Google play</strong></span>
      </div>
    </div>
  );
}

function LaptopArtwork() {
  return (
    <div className={styles.artwork} role="img" aria-label="PaySplit dashboard on a laptop">
      <Image src={`${landingAssets}/laptop.png`} width={3792} height={2303} alt="" loading="eager"
        sizes="(max-width: 400px) 520px, (max-width: 760px) 640px, (max-width: 1100px) 760px, 1010px" className={styles.laptop} />
      <Image src={`${landingAssets}/laptop-screen.png`} width={2446} height={2105} alt="" loading="eager"
        sizes="(max-width: 400px) 335px, (max-width: 760px) 415px, (max-width: 1100px) 490px, 652px" className={styles.screen} />
      <Image src={`${landingAssets}/platform.png`} width={4096} height={955} alt="" loading="eager"
        sizes="(max-width: 400px) 820px, (max-width: 760px) 1010px, (max-width: 1100px) 1200px, 1597px" className={styles.platform} />
    </div>
  );
}

export function LandingPage({ interactive = true, signedIn = false }: { interactive?: boolean; signedIn?: boolean }) {
  const TopBar = interactive ? "header" : "div";
  const Hero = interactive ? "main" : "div";
  const Heading = interactive ? "h1" : "p";
  return (
    <div className={styles.page} aria-hidden={interactive ? undefined : true} data-figma-frame="6239:53804">
      <TopBar className={styles.topBar}>
        <div className={styles.brand}>
          <Image src={`${landingAssets}/brand-mark.svg`} width={30} height={30} alt="" />
          <span>Paysplit</span>
        </div>
        <nav aria-label="Account access" className={styles.accountLinks}>
          {interactive && signedIn ? (
            <NavigationLink href="/dashboard" className={`${styles.accountLink} ${styles.dashboard} primary-action`}>
              Continue to Dashboard
            </NavigationLink>
          ) : (
            <>
              <AccountLink href="/sign-in" className={`${styles.accountLink} ${styles.login}`} interactive={interactive}>
                Login <Image src={`${landingAssets}/login-arrow.svg`} width={16} height={16} alt="" />
              </AccountLink>
              <AccountLink href="/sign-up" className={`${styles.accountLink} ${styles.getStarted} primary-action`} interactive={interactive}>
                Get Started
              </AccountLink>
            </>
          )}
        </nav>
      </TopBar>
      <Hero className={styles.hero}>
        <LaptopArtwork />
        <span className={styles.artworkShade} />
        <div className={styles.message}>
          <Heading className={styles.headline}>We automate salary partitions that ignite financial clarity.</Heading>
          <StoreBadges />
        </div>
      </Hero>
    </div>
  );
}
