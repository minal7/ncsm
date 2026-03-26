import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

export default function TermsPage() {
  return (
    <div className="max-w-3xl mx-auto">
      <Link href="/" className="flex items-center gap-2 text-[13px] text-text-muted hover:text-text-primary mb-6 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back
      </Link>

      <div className="bg-surface rounded-2xl shadow-subtle p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 bg-primary/10 rounded-xl">
            <FileText className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-[28px] font-bold tracking-tight text-text-primary">Terms of Service</h1>
            <p className="text-[13px] text-text-muted">Last updated: February 2026</p>
          </div>
        </div>

        <div className="space-y-6 text-[13px] text-text-secondary leading-relaxed">
          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">1. Acceptance of Terms</h2>
            <p>
              By accessing or using NCSM (National Car Social Media), you agree to be bound by these
              Terms of Service. If you do not agree to these terms, please do not use the platform.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">2. User Accounts</h2>
            <p>
              You are responsible for maintaining the confidentiality of your account credentials and for
              all activities that occur under your account. You must provide accurate information when
              creating your account and keep it updated. You must be at least 13 years old to use NCSM.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">3. User Content</h2>
            <p>
              You retain ownership of content you post on NCSM. By posting content, you grant NCSM a
              non-exclusive, worldwide, royalty-free license to use, display, and distribute your content
              on the platform. You are solely responsible for the content you post and must not post
              content that is illegal, harmful, threatening, abusive, or violates third-party rights.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">4. Prohibited Conduct</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>Impersonating any person or entity</li>
              <li>Posting spam, scams, or misleading content</li>
              <li>Harassing, bullying, or threatening other users</li>
              <li>Attempting to access other users&apos; accounts</li>
              <li>Using automated tools to scrape or interact with the platform</li>
              <li>Posting content that promotes illegal activities</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">5. Intellectual Property</h2>
            <p>
              The NCSM platform, including its design, logos, and features, is owned by NCSM and
              protected by intellectual property laws. You may not copy, modify, or distribute any part
              of the platform without permission.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">6. Termination</h2>
            <p>
              We reserve the right to suspend or terminate your account at any time for violations of
              these terms or for any reason at our discretion. You may delete your account at any time
              through the Settings page.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">7. Disclaimer</h2>
            <p>
              NCSM is provided &quot;as is&quot; without warranties of any kind. We do not guarantee that the
              platform will be available at all times or free from errors. We are not liable for any
              damages arising from your use of the platform.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">8. Changes to Terms</h2>
            <p>
              We may update these terms from time to time. Continued use of the platform after changes
              constitutes acceptance of the updated terms. We will notify users of significant changes.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">9. Contact</h2>
            <p>
              If you have questions about these Terms of Service, please reach out through the platform
              or visit our <Link href="/about" className="text-primary hover:underline">About page</Link>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
