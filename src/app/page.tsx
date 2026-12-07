import { getSession } from "@/lib/auth";
import { LandingNav } from "@/components/landing/LandingNav";
import { HeroSection } from "@/components/landing/HeroSection";
import { InteractiveFeatures } from "@/components/landing/InteractiveFeatures";
import { LearnixRailway } from "@/components/landing/LearnixRailway";
import { FaqSection } from "@/components/landing/FaqSection";
import { TestimonialsSection } from "@/components/landing/TestimonialsSection";
import { MulaiCtaSection } from "@/components/landing/MulaiCtaSection";
import { LandingFooter } from "@/components/landing/LandingFooter";

export default async function HomePage() {
  const session = await getSession();

  return (
    <div
      data-landing-page="true"
      style={{ colorScheme: "light" }}
      className="landing min-h-screen bg-[var(--landing-bg)]"
    >
      <LandingNav session={session} />
      <main>
        <HeroSection />
        <InteractiveFeatures />
        <LearnixRailway />
        <FaqSection />
        <TestimonialsSection />
        <MulaiCtaSection />
      </main>
      <LandingFooter />
    </div>
  );
}