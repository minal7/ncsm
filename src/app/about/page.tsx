import Link from "next/link";
import { Car, Users, Calendar, Sparkles, ArrowLeft } from "lucide-react";

export default function AboutPage() {
  return (
    <div className="max-w-3xl mx-auto">
      <Link href="/" className="flex items-center gap-2 text-[13px] text-text-muted hover:text-text-primary mb-6 transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back
      </Link>

      <div className="bg-surface rounded-2xl shadow-subtle p-6 sm:p-8 mb-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-3 bg-gradient-to-br from-primary to-accent rounded-2xl">
            <Car className="w-8 h-8 text-white" />
          </div>
          <div>
            <h1 className="text-[28px] font-bold tracking-tight text-text-primary">About NCSM</h1>
            <p className="text-[13px] text-text-muted">National Car Social Media</p>
          </div>
        </div>

        <div className="prose prose-sm max-w-none space-y-4 text-text-secondary">
          <p className="text-[14px] leading-relaxed">
            NCSM is the ultimate social platform built by car enthusiasts, for car enthusiasts.
            Whether you drive a classic muscle car, a JDM legend, a modern supercar, or a daily that
            you love — this is your community.
          </p>

          <p className="leading-relaxed">
            We believe every car has a story, and every owner deserves a place to share it. NCSM
            connects gearheads from all backgrounds to share builds, swap knowledge, discover events,
            and celebrate the culture that unites us all.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
        {[
          { icon: Car, title: "Share Your Garage", desc: "Showcase your rides with detailed specs, mods, and photos." },
          { icon: Users, title: "Connect", desc: "Follow builders, message owners, and grow your network." },
          { icon: Calendar, title: "Discover Events", desc: "Find car shows, meets, track days, and cruises near you." },
          { icon: Sparkles, title: "AI Assistant", desc: "Get car identification, mod advice, and buying tips from AI." },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="bg-surface rounded-2xl shadow-subtle p-5">
            <Icon className="w-6 h-6 text-primary mb-3" />
            <h3 className="font-semibold text-[13px] text-text-primary mb-1">{title}</h3>
            <p className="text-[11px] text-text-muted leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      <details className="mb-6 rounded-2xl bg-surface p-5 text-[13px] text-text-secondary shadow-subtle">
        <summary className="cursor-pointer font-medium text-text-primary">Demo photo credits</summary>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          <li>Dodge Challenger by HJUdall. <a className="underline" href="https://commons.wikimedia.org/wiki/File:22_Dodge_Challenger_SRT_Hellcat_Redeye.jpg">Source and CC0 dedication</a></li>
          <li>Toyota Supra by Tokumeigakarinoaoshima. <a className="underline" href="https://commons.wikimedia.org/wiki/File:Toyota_Supra_(A80)_front.JPG">Source and CC0 dedication</a></li>
          <li>Subaru WRX STI by AZCAR. <a className="underline" href="https://commons.wikimedia.org/wiki/File:2006-WRX-STI.jpg">Public-domain source</a></li>
          <li>Porsche 911 by Vauxford. <a className="underline" href="https://commons.wikimedia.org/wiki/File:2019_Porsche_911_Carrera_S_S-A_3.0_Front.jpg">Front photo</a>, <a className="underline" href="https://commons.wikimedia.org/wiki/File:2019_Porsche_911_Carrera_S_S-A_3.0_Rear.jpg">rear photo</a>, and <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Shown at reduced resolution.</li>
          <li>Chevrolet Impala by Christian Pogea. <a className="underline" href="https://commons.wikimedia.org/wiki/File:Chevrolet_Impala_1964_Lowrider.JPG">Public-domain source</a></li>
          <li>Ford Mustang by Tadekptaku. <a className="underline" href="https://commons.wikimedia.org/wiki/File:Shelby_Mustang_GT500_%22Eleanor%22_-1967.jpeg">Source</a> and <a className="underline" href="https://creativecommons.org/licenses/by-sa/2.0/">CC BY-SA 2.0</a>. Shown at reduced resolution.</li>
        </ul>
      </details>

      <p className="mb-6 text-[11px] leading-relaxed text-text-muted">
        The vehicle catalog includes <a className="underline" href="https://www.gov.uk/government/statistical-data-sets/vehicle-licensing-statistics-data-files">UK Department for Transport and DVLA vehicle licensing statistics</a>, licensed under the <a className="underline" href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>.
      </p>

      <div className="bg-surface rounded-2xl shadow-subtle p-6 text-center">
        <p className="text-[13px] text-text-muted">
          Built with passion. NCSM &copy; {new Date().getFullYear()}. All rights reserved.
        </p>
        <div className="flex justify-center gap-4 mt-3 text-[11px] text-text-muted">
          <Link href="/terms" className="hover:text-primary hover:underline transition-colors">Terms of Service</Link>
          <Link href="/privacy" className="hover:text-primary hover:underline transition-colors">Privacy Policy</Link>
        </div>
      </div>
    </div>
  );
}
