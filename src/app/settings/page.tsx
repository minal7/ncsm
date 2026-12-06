"use client";

import { useState, useEffect, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  User, Bell, Shield, Palette, LogOut,
  Moon, Sun, Monitor, Globe, Lock, Eye, Trash2, Car, ChevronRight, CheckCheck,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useCars } from "@/hooks/useCars";
import {
  getUser,
  createOrUpdateUser,
  clearUserDisplayCar,
  syncUserProfileReferences,
} from "@/lib/firestore";
import { isConfigured } from "@/lib/firebase";
import { readDemoProfile, writeDemoProfile } from "@/lib/demo-state";
import { mockUsers } from "@/lib/mock-data";

type SettingsSection = "account" | "notifications" | "privacy" | "appearance";
const defaultPrivacy = {
  profilePublic: true, showLocation: true, showEmail: false, allowDMs: true, sendReadReceipts: false,
};

export default function SettingsPage() {
  const { user, logOut, isDemoMode } = useAuth();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const { cars, loading: carsLoading } = useCars();
  const [activeSection, setActiveSection] = useState<SettingsSection>("account");
  const [notifSettings, setNotifSettings] = useState({
    likes: true, comments: true, follows: true, events: true, messages: true, email: false,
  });
  const [privacySettings, setPrivacySettings] = useState(defaultPrivacy);
  const [loadedPreferencesFor, setLoadedPreferencesFor] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [preferencesSaving, setPreferencesSaving] = useState(false);
  const [preferencesError, setPreferencesError] = useState("");
  const [displayCarId, setDisplayCarId] = useState<string>("");
  const [displayCarSaving, setDisplayCarSaving] = useState(false);
  const userId = user?.uid;
  const useFirebase = isConfigured && !isDemoMode && !!user;
  const preferenceOwner = isDemoMode || !isConfigured ? "demo" : userId;
  const userCars = useMemo(
    () => (userId ? cars.filter((c) => c.ownerId === userId) : []),
    [cars, userId]
  );

  useEffect(() => {
    if (!useFirebase || !userId) return;
    let active = true;
    getUser(userId).then((profile) => {
      if (!active) return;
      if (profile?.displayCar) {
        const match = userCars.find((c) => c.id === profile.displayCar?.carId) ||
          userCars.find(
            (c) =>
              c.year === profile.displayCar!.year &&
              c.make === profile.displayCar!.make &&
              c.model === profile.displayCar!.model
          );
        setDisplayCarId(match?.id ?? "");
      } else {
        setDisplayCarId("");
      }
    }).catch(() => { });
    return () => { active = false; };
  }, [useFirebase, userId, userCars]);

  useEffect(() => {
    if (!preferenceOwner) return;
    let active = true;
    const profile = useFirebase ? getUser(preferenceOwner, { refresh: true }) : Promise.resolve(readDemoProfile(mockUsers[0]));
    profile.then(saved => {
      if (!active) return;
      setPrivacySettings({ ...defaultPrivacy, ...saved?.privacySettings });
      if (saved?.notificationSettings) setNotifSettings(saved.notificationSettings);
      setLoadedPreferencesFor(preferenceOwner);
      setPreferencesError("");
    }).catch(() => {
      if (active) setPreferencesError("Could not load your saved preferences.");
    });
    return () => { active = false; };
  }, [useFirebase, preferenceOwner, loadAttempt]);

  const handleDisplayCarChange = async (carId: string) => {
    setDisplayCarId(carId);
    if (!useFirebase || !user) return;
    setDisplayCarSaving(true);
    try {
      if (!carId) {
        await clearUserDisplayCar(user.uid);
        await syncUserProfileReferences(user.uid, { displayCar: null });
        return;
      }
      const car = userCars.find((c) => c.id === carId);
      if (car) {
        await createOrUpdateUser(user.uid, {
          displayCar: { make: car.make, model: car.model, year: car.year, carId: car.id },
        });
        await syncUserProfileReferences(user.uid, {
          displayCar: { make: car.make, model: car.model, year: car.year, carId: car.id },
        });
      }
    } finally {
      setDisplayCarSaving(false);
    }
  };

  const savePreferences = async (patch: Parameters<typeof createOrUpdateUser>[1], rollback: () => void) => {
    setPreferencesError("");
    if (!useFirebase || !user) return;
    setPreferencesSaving(true);
    try {
      await createOrUpdateUser(user.uid, patch);
    } catch {
      rollback();
      setPreferencesError("Could not save your preferences. Please try again.");
    } finally {
      setPreferencesSaving(false);
    }
  };

  const handleNotifToggle = (key: keyof typeof notifSettings) => {
    const updated = { ...notifSettings, [key]: !notifSettings[key] };
    setNotifSettings(updated);
    void savePreferences({ notificationSettings: updated }, () => setNotifSettings(notifSettings));
  };

  const handlePrivacyToggle = (key: keyof typeof privacySettings) => {
    const updated = { ...privacySettings, [key]: !privacySettings[key] };
    setPrivacySettings(updated);
    if (!useFirebase) {
      writeDemoProfile({ privacySettings: updated });
      return;
    }
    void savePreferences({ privacySettings: { [key]: updated[key] } }, () => setPrivacySettings(privacySettings));
  };

  const handleLogout = async () => {
    setLogoutError("");
    try {
      await logOut();
      router.push(isDemoMode ? "/" : "/signin");
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "Unable to sign out. Please try again.");
    }
  };

  const sections = [
    { key: "account" as const, label: "Account", icon: User },
    { key: "notifications" as const, label: "Notifications", icon: Bell },
    { key: "privacy" as const, label: "Privacy", icon: Shield },
    { key: "appearance" as const, label: "Appearance", icon: Palette },
  ];

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-[28px] font-bold tracking-tight text-text-primary">Settings</h1>
        <p className="text-[14px] text-text-muted mt-1">Manage your account and preferences</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6">
        <nav className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0">
          {sections.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setActiveSection(key)}
              className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] font-medium whitespace-nowrap transition-all ${activeSection === key ? "bg-surface-hover text-text-primary" : "text-text-muted hover:bg-surface-hover hover:text-text-secondary"}`}>
              <Icon className={`w-4 h-4 ${activeSection === key ? "text-primary" : ""}`} />{label}
            </button>
          ))}
          <div className="hidden md:block border-t border-border my-2" />
          <button onClick={handleLogout} className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] font-medium text-danger hover:bg-danger/5 transition-colors whitespace-nowrap">
            <LogOut className="w-4 h-4" />{isDemoMode ? "Exit demo" : "Sign Out"}
          </button>
          {logoutError && <p className="text-[11px] text-danger px-3.5">{logoutError}</p>}
        </nav>

        <div className="bg-surface rounded-2xl p-6 shadow-subtle">
          {preferencesError && (activeSection === "notifications" || activeSection === "privacy") && (
            <p role="alert" className="mb-4 text-[13px] text-danger">
              {preferencesError} {loadedPreferencesFor !== preferenceOwner && (
                <button className="underline" onClick={() => setLoadAttempt(n => n + 1)}>Try again</button>
              )}
            </p>
          )}
          {activeSection === "account" && (
            <div className="space-y-6">
              <h2 className="text-[17px] font-semibold text-text-primary">Account</h2>
              <div className="flex items-center gap-4 p-4 bg-surface-hover rounded-2xl">
                <img src={user?.photoURL || "https://api.dicebear.com/9.x/avataaars/svg?seed=User"} alt="Avatar" className="w-14 h-14 rounded-full object-cover" />
                <div>
                  <p className="font-semibold text-[14px] text-text-primary">{user?.displayName || "Demo User"}</p>
                  <p className="text-[12px] text-text-muted">{user?.email || "demo@ncsm.app"}</p>
                </div>
                <button onClick={() => router.push("/profile")} className="ml-auto px-3.5 py-1.5 bg-primary/10 text-primary rounded-full text-[12px] font-medium hover:bg-primary/15 transition-colors">Edit Profile</button>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-3.5 bg-surface-hover rounded-xl">
                  <div className="flex items-center gap-2.5"><Globe className="w-4 h-4 text-text-muted" /><span className="text-[13px] text-text-primary">Language</span></div>
                  <span className="text-[13px] text-text-muted">English</span>
                </div>
                {useFirebase && (
                  <div className="flex items-center gap-3 p-3.5 bg-surface-hover rounded-xl">
                    <Car className="w-4 h-4 text-text-muted shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-[13px] text-text-primary block">Display car (flair)</span>
                      <span className="text-[11px] text-text-muted">Shown next to your name on posts and comments</span>
                    </div>
                    <select
                      value={displayCarId}
                      onChange={(e) => handleDisplayCarChange(e.target.value)}
                      disabled={displayCarSaving || carsLoading || userCars.length === 0}
                      className="bg-surface border border-border rounded-xl px-3 py-1.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/30 min-w-[140px]"
                    >
                      <option value="">None</option>
                      {userCars.map((car) => (
                        <option key={car.id} value={car.id}>
                          {car.year} {car.make} {car.model}
                        </option>
                      ))}
                    </select>
                    {(displayCarSaving || carsLoading) && (
                      <span className="text-[11px] text-text-muted">
                        {carsLoading ? "Loading garage..." : "Saving..."}
                      </span>
                    )}
                  </div>
                )}
                {useFirebase && !carsLoading && userCars.length === 0 && (
                  <div className="p-3.5 bg-primary/5 rounded-xl">
                    <p className="text-[13px] text-text-primary">Add a car to your garage to pick a flair.</p>
                    <button onClick={() => router.push("/garage")} className="mt-1.5 text-[12px] font-medium text-primary hover:text-primary-hover transition-colors">
                      Go to Garage
                    </button>
                  </div>
                )}
                {isDemoMode && (
                  <div className="p-3.5 bg-warning/8 rounded-xl">
                    <p className="text-[13px] text-warning font-medium">Demo Mode Active</p>
                    <p className="text-[11px] text-text-muted mt-0.5">Sign in with Google to enable all features</p>
                  </div>
                )}
              </div>
              <div className="pt-4 border-t border-border">
                {!showDeleteConfirm ? (
                  <button onClick={() => setShowDeleteConfirm(true)} className="flex items-center gap-2 text-[13px] text-danger hover:text-danger/80 transition-colors">
                    <Trash2 className="w-4 h-4" /> Request Account Deletion
                  </button>
                ) : (
                  <div className="p-4 bg-danger/5 border border-danger/20 rounded-2xl animate-fade-in">
                    <p className="text-[13px] text-text-primary font-medium mb-1">Need to delete your account?</p>
                    <p className="text-[11px] text-text-muted mb-3">Account deletion requests are handled through support. Review the privacy policy and contact us from the About page.</p>
                    <div className="flex gap-2">
                      <button onClick={() => setShowDeleteConfirm(false)} className="flex-1 py-2 bg-surface-hover rounded-xl text-[12px] font-medium text-text-secondary hover:bg-border transition-colors">Cancel</button>
                      <Link href="/privacy" className="flex-1 py-2 bg-danger text-white rounded-xl text-[12px] font-medium hover:bg-danger/90 transition-colors text-center">View Privacy &amp; Support</Link>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeSection === "notifications" && (
            <div className="space-y-6">
              <h2 className="text-[17px] font-semibold text-text-primary">Notifications</h2>
              <div className="space-y-2">
                {([
                  { key: "likes" as const, label: "Likes on your posts" },
                  { key: "comments" as const, label: "Comments on your posts" },
                  { key: "follows" as const, label: "New followers" },
                ]).map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between p-3.5 bg-surface-hover rounded-xl">
                    <span className="text-[13px] text-text-primary">{label}</span>
                    <button onClick={() => handleNotifToggle(key)} disabled={preferencesSaving || loadedPreferencesFor !== preferenceOwner}
                      role="switch" aria-checked={notifSettings[key]} aria-label={label}
                      className={`relative w-11 h-6 rounded-full transition-colors ${notifSettings[key] ? "bg-primary" : "bg-border"}`}>
                      <span className="absolute top-1 w-4 h-4 bg-white rounded-full transition-transform shadow-sm"
                        style={{ left: notifSettings[key] ? "22px" : "4px" }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === "privacy" && (
            <div className="space-y-6">
              <h2 className="text-[17px] font-semibold text-text-primary">Privacy & Security</h2>
              <div className="space-y-2">
                {useFirebase && (
                  <Link href="/messages/encryption" className="flex items-center gap-3 rounded-xl bg-surface-hover p-3.5 hover:text-primary">
                    <Lock className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                    <div className="flex-1">
                      <span className="block text-[13px] text-text-primary">Message PIN encryption</span>
                      <span className="text-[11px] text-text-muted">Use a PIN and passkey for encrypted messages</span>
                    </div>
                    <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                  </Link>
                )}
                {([
                  { key: "allowDMs" as const, label: "Allow messages", desc: "Let anyone send you messages", icon: Shield },
                  { key: "sendReadReceipts" as const, label: "Send read receipts", desc: "Let people see when you’ve read their messages", icon: CheckCheck },
                  { key: "profilePublic" as const, label: "Public profile", desc: "Anyone can see your profile", icon: Eye },
                  { key: "showLocation" as const, label: "Show location", desc: "Display your location on profile", icon: Globe },
                  { key: "showEmail" as const, label: "Show email", desc: "Display email on your profile", icon: Lock },
                ]).map(({ key, label, desc, icon: Icon }) => (
                  <div key={key} className="flex items-center gap-3 p-3.5 bg-surface-hover rounded-xl">
                    <Icon className="w-4 h-4 text-text-muted shrink-0" />
                    <div className="flex-1">
                      <span className="text-[13px] text-text-primary block">{label}</span>
                      <span id={`privacy-${key}`} className="text-[11px] text-text-muted">{desc}</span>
                    </div>
                    <button onClick={() => handlePrivacyToggle(key)} disabled={preferencesSaving || loadedPreferencesFor !== preferenceOwner}
                      role="switch" aria-checked={privacySettings[key]} aria-label={label} aria-describedby={`privacy-${key}`}
                      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${privacySettings[key] ? "bg-primary" : "bg-border"}`}>
                      <span className="absolute top-1 w-4 h-4 bg-white rounded-full transition-transform shadow-sm"
                        style={{ left: privacySettings[key] ? "22px" : "4px" }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeSection === "appearance" && (
            <div className="space-y-6">
              <h2 className="text-[17px] font-semibold text-text-primary">Appearance</h2>
              <div>
                <label className="text-[12px] text-text-muted mb-3 block uppercase tracking-wider font-semibold">Theme</label>
                <div className="grid grid-cols-3 gap-3">
                  {([
                    { key: "light", label: "Light", icon: Sun },
                    { key: "dark", label: "Dark", icon: Moon },
                    { key: "system", label: "System", icon: Monitor },
                  ]).map(({ key, label, icon: Icon }) => (
                    <button key={key} onClick={() => setTheme(key)}
                      className={`flex flex-col items-center gap-2 p-4 rounded-2xl transition-all ${theme === key ? "bg-primary/10 text-primary ring-2 ring-primary/30" : "bg-surface-hover text-text-secondary hover:bg-border"}`}>
                      <Icon className="w-5 h-5" />
                      <span className="text-[12px] font-medium">{label}</span>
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
