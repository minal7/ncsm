import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";

export default function PrivacyPage() {
  return (
    <div className="max-w-3xl mx-auto">
      <Link href="/" className="flex items-center gap-2 text-[13px] text-text-muted hover:text-text-primary mb-6 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back
      </Link>

      <div className="bg-surface rounded-2xl shadow-subtle p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 bg-primary/10 rounded-xl">
            <Shield className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-[28px] font-bold tracking-tight text-text-primary">Privacy Policy</h1>
            <p className="text-[13px] text-text-muted">Last updated: February 2026</p>
          </div>
        </div>

        <div className="space-y-6 text-[13px] text-text-secondary leading-relaxed">
          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">1. Information We Collect</h2>
            <p className="mb-2">When you use NCSM, we may collect the following information:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Account information:</strong> Name, email address, and profile photo provided through Google Sign-In</li>
              <li><strong>Profile data:</strong> Bio, location, and other information you choose to add</li>
              <li><strong>Content:</strong> Posts, comments, car listings, photos, and messages you create</li>
              <li><strong>Usage data:</strong> Interactions such as likes, follows, RSVPs, and bookmarks</li>
              <li><strong>Device information:</strong> Browser type, IP address, and general location for security purposes</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">2. How We Use Your Information</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>To provide and maintain the NCSM platform</li>
              <li>To personalize your experience and show relevant content</li>
              <li>To enable communication between users</li>
              <li>To send notifications about activity on your account</li>
              <li>To improve the platform and develop new features</li>
              <li>To protect against fraud, abuse, and security threats</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">3. Data Storage & Security</h2>
            <p>
              Your data is stored securely using Google Firebase infrastructure, which provides
              encryption at rest and in transit. We implement access controls and security rules to
              protect your data. However, no method of electronic storage is 100% secure, and we
              cannot guarantee absolute security.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">4. Data Sharing</h2>
            <p className="mb-2">We do not sell your personal information. We may share data in these limited circumstances:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Public content:</strong> Posts, car listings, and profile information you choose to make public</li>
              <li><strong>Service providers:</strong> Firebase (Google) for hosting, authentication, and storage</li>
              <li><strong>Legal requirements:</strong> When required by law or to protect our rights</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">5. Your Rights</h2>
            <p className="mb-2">You have the right to:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Access and download your personal data</li>
              <li>Update or correct your profile information</li>
              <li>Delete your account and associated data</li>
              <li>Control your privacy settings (profile visibility, location sharing, etc.)</li>
              <li>Opt out of non-essential notifications</li>
            </ul>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">6. Cookies & Local Storage</h2>
            <p>
              We use browser local storage to save your theme preference and session state. We do not
              use third-party tracking cookies. Firebase may use cookies for authentication purposes.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">7. Children&apos;s Privacy</h2>
            <p>
              NCSM is not intended for users under 13 years of age. We do not knowingly collect
              personal information from children under 13.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">8. Changes to This Policy</h2>
            <p>
              We may update this Privacy Policy from time to time. We will notify you of any significant
              changes by posting the new policy on this page and updating the &quot;Last updated&quot; date.
            </p>
          </section>

          <section>
            <h2 className="text-[17px] font-semibold text-text-primary mb-2">9. Contact</h2>
            <p>
              If you have questions about this Privacy Policy or your data, please visit our{" "}
              <Link href="/about" className="text-primary hover:underline">About page</Link> or reach
              out through the platform.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
