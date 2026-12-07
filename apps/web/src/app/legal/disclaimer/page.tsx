import type { Metadata } from "next";

import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Astrology & AI disclaimer" };

export default function Disclaimer() {
  return (
    <LegalPage title="Astrology & AI disclaimer">
      <h2>Astrology is interpretive, not predictive science</h2>
      <p>
        Astryva calculates planetary positions from astronomical ephemerides, and those positions are
        accurate within the stated tolerances. Astrological <strong>interpretation</strong> of those
        positions is a traditional practice. It is not scientifically established as a method of
        predicting events, personality or outcomes.
      </p>
      <p>
        Readings are offered as reflective, traditional guidance. They are not guarantees, and they
        are not a substitute for advice from qualified medical, legal, financial, psychological or
        other professionals. Do not make health, legal or financial decisions based on a reading.
      </p>
      <h2>About the AI guide</h2>
      <ul>
        <li>The AI guide is a language model. It explains chart data produced by Astryva&apos;s calculation engine; it does not calculate charts itself.</li>
        <li>AI output can be wrong, incomplete or inconsistent. Different astrological traditions also disagree with one another.</li>
        <li>If you are in crisis or thinking about harming yourself, contact local emergency services or a crisis line immediately.</li>
      </ul>
      <h2>Calculation conventions</h2>
      <p>
        Charts use the sidereal zodiac with the Lahiri ayanamsa, whole-sign houses and the mean lunar
        node by default. Other conventions can produce different results; the settings used are
        recorded with every chart.
      </p>
    </LegalPage>
  );
}
