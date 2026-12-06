"use client";

import { useAuth } from "@/contexts/AuthContext";
import { CommunityFeed } from "@/components/feed/CommunityFeed";
import { WelcomeLanding } from "@/components/home/WelcomeLanding";

export default function HomePage() {
  const { user, isDemoMode, loading, setDemoMode } = useAuth();
  if (user || isDemoMode) return <CommunityFeed />;

  return (
    <WelcomeLanding
      loading={loading}
      onExplore={() => {
        setDemoMode(true);
        window.scrollTo(0, 0);
      }}
    />
  );
}
