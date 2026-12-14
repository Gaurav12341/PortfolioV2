import { BASE_URL, SOCIAL_LINKS } from "@/lib/constants";

/* "<" escaped so a value can never close the script tag */
const json = (o: object) => JSON.stringify(o).replace(/</g, "\\u003c");

/**
 * JSON-LD (PHASES.md Phase 8): a Person and the WebSite it belongs to.
 * Facts from PHASES.md §11 only.
 */
export default function StructuredData() {
  const person = {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": `${BASE_URL}/#person`,
    name: "Gaurav Raj",
    givenName: "Gaurav",
    familyName: "Raj",
    url: BASE_URL,
    image: `${BASE_URL}/images/portrait-anime.webp`,
    jobTitle: "Backend & AI Engineer",
    description:
      "Backend & AI Engineer building distributed systems and RAG pipelines that stay up under real load, in .NET, Node.js, Kafka, Kubernetes and Python.",
    worksFor: { "@type": "Organization", name: "Honeywell" },
    alumniOf: { "@type": "CollegeOrUniversity", name: "SRM Institute of Science and Technology" },
    address: { "@type": "PostalAddress", addressLocality: "Bengaluru", addressCountry: "IN" },
    sameAs: SOCIAL_LINKS.map((l) => l.href),
    knowsAbout: [
      "Backend engineering",
      "Distributed systems",
      ".NET",
      "Node.js",
      "Kafka",
      "Kubernetes",
      "PostgreSQL",
      "Retrieval-augmented generation",
      "LLM evaluation",
    ],
  };

  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${BASE_URL}/#website`,
    name: "Gaurav Raj",
    url: BASE_URL,
    author: { "@id": `${BASE_URL}/#person` },
  };


  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json(person) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json(website) }} />
    </>
  );
}

/**
 * ProfilePage for the home page only (case studies are not profile pages).
 * Points at the site-wide Person so Google reads the home page as that
 * person's profile, which is what name searches look for.
 */
export function ProfilePageData() {
  const profilePage = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    "@id": `${BASE_URL}/#profilepage`,
    url: BASE_URL,
    name: "Gaurav Raj · Backend & AI Engineer",
    mainEntity: { "@id": `${BASE_URL}/#person` },
    isPartOf: { "@id": `${BASE_URL}/#website` },
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json(profilePage) }} />;
}
