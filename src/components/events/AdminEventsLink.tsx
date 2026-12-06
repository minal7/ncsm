"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

export function AdminEventsLink() {
  const { user } = useAuth();
  const [uid, setUid] = useState("");
  useEffect(() => {
    let active = true;
    user?.getIdTokenResult().then(({ claims }) => {
      if (active && (claims.eventAdmin === true || claims.admin === true)) setUid(user.uid);
    }).catch(() => {});
    return () => { active = false; };
  }, [user]);
  return user && uid === user.uid ? <Link href="/events/review" className="text-sm font-medium text-primary hover:underline">Review submissions</Link> : null;
}
