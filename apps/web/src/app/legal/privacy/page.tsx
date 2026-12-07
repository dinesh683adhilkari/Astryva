import type { Metadata } from "next";

import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy policy (draft)" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" draft>
      <h2>What we collect</h2>
      <ul>
        <li><strong>Account data:</strong> email address and authentication records.</li>
        <li><strong>Birth data:</strong> name or preferred name, date, time and place of birth, coordinates and timezone, for each birth profile you create.</li>
        <li><strong>Conversations:</strong> questions you ask the AI guide and its answers, according to your history settings.</li>
        <li><strong>Payments:</strong> transaction references and status from the payment provider. We do not store card or wallet credentials.</li>
        <li><strong>Usage and diagnostics:</strong> feature usage counts and error logs needed to operate and secure the service.</li>
      </ul>
      <h2>How we use it</h2>
      <p>
        To calculate your charts, generate readings you request, operate your subscription, prevent
        abuse and improve reliability. We do not sell personal data.
      </p>
      <h2>AI processing</h2>
      <p>
        When you ask the AI guide a question, the relevant chart data and your question are sent to
        the AI provider configured for the service, under that provider&apos;s data-processing terms.
        The current provider will be named here before launch.
      </p>
      <h2>Your choices</h2>
      <ul>
        <li>View, correct or delete any birth profile.</li>
        <li>Delete individual conversations or your whole history.</li>
        <li>Export your data, or delete your account and associated data.</li>
      </ul>
      <h2>Contact</h2>
      <p>A contact address for privacy requests will be published before launch.</p>
    </LegalPage>
  );
}
