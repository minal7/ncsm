"use client";

import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import {
  Settings, User, Bell, Shield, Palette, LogOut, ChevronRight,
  Moon, Sun, Monitor, Globe, Lock, Eye, EyeOff, Trash2,
} from "lucide-react";
import { useTheme } from "next-themes";

type SettingsSection = "account" | "notifications" | "privacy" | "appearance";

export default function SettingsPage() {
  const { user, logOut, isDemoMode } = useAuth();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<SettingsSection>("account");
  const [notifSettings, setNotifSettings] = useState({
    likes: true, comments: true, follows: true, events: true, messages: true, email: false,
  });
  const [privacySettings, setPrivacySettings] = useState({
    profilePublic: true, showLocation: true, showEmail: false, allowDMs: true,
  });
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleLogout = async () => {
    await logOut();
    router.push("/signin");
  };

  const sections = [
    { key: "account" as const, label: "Account", icon: User },
    { key: "notifications" as const, label: "Notifications", icon: Bell },
    { key: "privacy" as const, label: "Privacy", icon: Shield },
    { key: "appearance" as const, label: "Appearance", icon: Palette },
  ];

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2 bg-primary/10 rounded-xl"><Settings className="w-6 h-6 text-primary" /></div>
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Settings</h1>
          <p className="text-sm text-text-muted">Manage your account and preferences</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6">
        <nav className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0">
          {sections.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setActiveSection(key)}
              className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${activeSection === key ? "bg-primary text-white" : "text-text-secondary hover:bg-surface-hover"}`}>
              <Icon className="w-4 h-4" />{label}
            </button>
          ))}
          <div className="hidden md:block border-t border-border my-2" />
          <button onClick={handleLogout} className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-medium text-danger hover:bg-danger/10 transition-colors whitespace-nowrap">
            <LogOut className="w-4 h-4" />Sign Out
          </button>
        </nav>

        <div className="bg-surface border border-border rounded-2xl p-6">
          {activeSection === "account" && (
            <div className="space-y-6">
              <h2 className="text-lg font-semibold text-text-primary">Account</h2>
              <div className="flex items-center gap-4 p-4 bg-surface-hover rounded-xl">
                <img src={user?.photoURL || "https://api.dicebear.com/9.x/avataaars/svg?seed=User"} alt="Avatar" className="w-14 h-14 rounded-full object-cover" />
                <div>
                  <p className="font-semibold text-text-primary">{user?.displayName || "Demo User"}</p>
                  <p className="text-sm text-text-muted">{user?.email || "demo@ncsm.app"}</p>
                </div>
                <button onClick={() => router.push("/profile")} className="ml-auto px-3 py-1.5 bg-primary/10 text-primary rounded-lg text-xs font-medium hover:bg-primary/20 transition-colors">Edit Profile</button>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 bg-surface-hover rounded-xl">
                  <div className="flex items-center gap-2"><Globe className="w-4 h-4 text-text-muted" /><span className="text-sm text-text-primary">Language</span></div>
                  <span className="text-sm text-text-muted">English</span>
                </div>
                {isDemoMode && (
                  <div className="p-3 bg-warning/10 border border-warning/20 rounded-xl">
                    <p className="text-sm text-warning font-medium">Demo Mode Active</p>
                    <p className="text-xs text-text-muted mt-0.5">Sign in with Google to enable all features</p>
                  </div>
                )}
              </div>
              <div className="pt-4 border-t border-border">
                {!showDeleteConfirm ? (
                  <button onClick={() => setShowDeleteConfirm(true)} className="flex items-center gap-2 text-sm text-danger hover:text-danger/80 transition-colors">
                    <Trash2 className="w-4 h-4" /> Delete Account
                  </button>
                ) : (
                  <div className="p-4 bg-danger/5 border border-danger/20 rounded-xl animate-fade-in">
                    <p className="text-sm text-text-primary font-medium mb-1">Are you sure?</p>
                    <p className="text-xs text-text-muted mb-3">This will permanently delete your account and all data. This cannot be undone.</p>
                    <div className="flex gap-2">
                      <button onClick={() => setShowDeleteConfirm(false)} className="flex-1 py-2 bg-surface-hover border border-border rounded-lg text-xs font-medium text-text-secondary hover:bg-border transition-colors">Cancel</button>
                      <button onClick={async () => { await logOut(); router.push("/signin"); }} className="flex-1 py-2 bg-danger text-white rounded-lg text-xs font-medium hover:bg-danger/90 transition-colors">Delete Account</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSection === "notifications" && (
            <div className="space-y-6">
              <h2 className="text-lg font-semibold text-text-primary">Notifications</h2>
              <div className="space-y-3">
                {([
                  { key: "likes" as const, label: "Likes on your posts" },
                  { key: "comments" as const, label: "Comments on your posts" },
                  { key: "follows" as const, label: "New followers" },
                  { key: "events" as const, label: "Event reminders" },
                  { key: "messages" as const, label: "New messages" },
                  { key: "email" as const, label: "Email notifications" },
                ]).map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between p-3 bg-surface-hover rounded-xl">
                    <span className="text-sm text-text-primary">{label}</span>
                    <button onClick={() => setNotifSettings((s) => ({ ...s, [key]: !s[key] }))}
                      className={`relative w-10 h-5 rounded-full transition-colors ${notifSettings[key] ? "bg-primary" : "bg-border"}`}>
                      <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-transform shadow-sm ${notifSettings[key] ? "left-5.5 translate-x-0" : "left-0.5"}`}
                        style={{ left: notifSettings[key] ? "22px" : "2px" }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === "privacy" && (
            <div className="space-y-6">
              <h2 className="text-lg font-semibold text-text-primary">Privacy & Security</h2>
              <div className="space-y-3">
                {([
                  { key: "profilePublic" as const, label: "Public profile", desc: "Anyone can see your profile", icon: Eye },
                  { key: "showLocation" as const, label: "Show location", desc: "Display your location on profile", icon: Globe },
                  { key: "showEmail" as const, label: "Show email", desc: "Display email on your profile", icon: Lock },
                  { key: "allowDMs" as const, label: "Allow messages", desc: "Let anyone send you messages", icon: Shield },
                ]).map(({ key, label, desc, icon: Icon }) => (
                  <div key={key} className="flex items-center gap-3 p-3 bg-surface-hover rounded-xl">
                    <Icon className="w-4 h-4 text-text-muted shrink-0" />
                    <div className="flex-1">
                      <span className="text-sm text-text-primary block">{label}</span>
                      <span className="text-xs text-text-muted">{desc}</span>
                    </div>
                    <button onClick={() => setPrivacySettings((s) => ({ ...s, [key]: !s[key] }))}
                      className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${privacySettings[key] ? "bg-primary" : "bg-border"}`}>
                      <span className="absolute top-0.5 w-4 h-4 bg-white rounded-full transition-transform shadow-sm"
                        style={{ left: privacySettings[key] ? "22px" : "2px" }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === "appearance" && (
            <div className="space-y-6">
              <h2 className="text-lg font-semibold text-text-primary">Appearance</h2>
              <div>
                <label className="text-sm text-text-muted mb-3 block">Theme</label>
                <div className="grid grid-cols-3 gap-3">
                  {([
                    { key: "light", label: "Light", icon: Sun },
                    { key: "dark", label: "Dark", icon: Moon },
                    { key: "system", label: "System", icon: Monitor },
                  ]).map(({ key, label, icon: Icon }) => (
                    <button key={key} onClick={() => setTheme(key)}
                      className={`flex flex-col items-center gap-2 p-4 rounded-xl border transition-all ${theme === key ? "border-primary bg-primary/10 text-primary" : "border-border bg-surface-hover text-text-secondary hover:bg-border"}`}>
                      <Icon className="w-5 h-5" />
                      <span className="text-xs font-medium">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
