import Hero from "@/components/hero/hero";
import ContactSection from "@/components/sections/contact/contact-section";
import { ExperienceTimeline } from "@/components/sections/about/experience-timeline";
import WorkShowcase from "@/components/sections/work/work-showcase";
import SupportRagSection from "@/components/sections/featured/supportrag-section";
import AboutScrollSection from "@/components/sections/about/about-scroll-section";
import AboutSection from "@/components/sections/about/about-section";
import { ProfilePageData } from "@/components/common/structured-data";

/**
 * Server component. No preloader: the hero text is in the initial HTML and
 * is the LCP element. Heavy sections hydrate on their own.
 */
export default function Home() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center">
      <ProfilePageData />
      <Hero />

      {/* Scroll sequence: frames, then the portrait reveal (Phase 5) */}
      <AboutScrollSection />

      {/* Work = featured project + work case studies */}
      <div id="work" className="w-full">
        <SupportRagSection />
        <WorkShowcase />
      </div>

      <section id="about" aria-label="About" className="w-full">
        <AboutSection />
      </section>

      <section id="experience" aria-labelledby="experience-title" className="w-full">
        <ExperienceTimeline />
      </section>

      <section id="contact" aria-label="Contact" className="w-full">
        <ContactSection />
      </section>
    </div>
  );
}
