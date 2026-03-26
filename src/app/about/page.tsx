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
