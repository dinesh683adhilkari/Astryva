import type { Metadata } from "next";
import Link from "next/link";

import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Terms of service (draft)" };

export default function Terms() {
  return (
    <LegalPage title="Terms of service" draft>
      <h2>The service</h2>
      <p>
        Astryva provides astrological calculations and AI-assisted interpretations for personal,
        reflective use. Please read the <Link href="/legal/disclaimer" className="text-gold-300 underline">astrology &amp; AI disclaimer</Link>,
        which forms part of these terms.
      </p>
      <h2>Your account</h2>
      <ul>
        <li>You are responsible for keeping your login credentials secure.</li>
        <li>Only enter another person&apos;s birth details with their permission.</li>
        <li>Do not misuse the service, attempt to access other users&apos; data, or circumvent usage limits.</li>
      </ul>
      <h2>Subscriptions and refunds</h2>
      <p>
        Paid plans, their prices, billing periods and refund conditions will be stated here and at
        checkout before any paid plan is offered.
      </p>
      <h2>Limitation of liability</h2>
      <p>
        Readings are not guarantees. To the extent permitted by law, Astryva is not liable for
        decisions made on the basis of astrological content.
      </p>
    </LegalPage>
  );
}
