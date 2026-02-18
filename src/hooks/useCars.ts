"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import { subscribeCars, createCar, toggleLike, getCar as firestoreGetCar } from "@/lib/firestore";
import { deleteDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { mockCars } from "@/lib/mock-data";
import type { Car } from "@/types";

export function useCars() {
  const { user, isDemoMode } = useAuth();
  const [cars, setCars] = useState<Car[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && !isDemoMode && !!user;

  useEffect(() => {
    if (!useFirebase) {
      setCars(mockCars);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = subscribeCars((newCars) => {
      setCars(newCars);
      setLoading(false);
    });
    return () => unsub();
  }, [useFirebase]);

  const addCar = useCallback(
    async (data: {
      make: string;
      model: string;
      year: number;
      color: string;
      description: string;
      images: string[];
      specs?: Record<string, unknown>;
      mods?: string[];
    }) => {
      if (!useFirebase || !user) {
        const newCar: Car = {
          id: `local_${Date.now()}`,
          ownerId: "1",
          ownerName: "You",
          ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=You",
          ...data,
          likes: 0,
          createdAt: new Date(),
        };
        setCars((prev) => [newCar, ...prev]);
        return;
      }
      await createCar({
        ownerId: user.uid,
        ownerName: user.displayName || "User",
        ownerPhoto: user.photoURL || "",
        ...data,
      });
    },
    [useFirebase, user]
  );

  const likeCar = useCallback(
    async (carId: string): Promise<boolean> => {
      if (!useFirebase || !user) {
        setCars((prev) =>
          prev.map((c) =>
            c.id === carId ? { ...c, likes: c.likes + 1 } : c
          )
        );
        return true;
      }
      return toggleLike("cars", carId, user.uid);
    },
    [useFirebase, user]
  );

  const getCarById = useCallback(
    async (carId: string): Promise<Car | null> => {
      if (!useFirebase) {
        return mockCars.find((c) => c.id === carId) || null;
      }
      return firestoreGetCar(carId);
    },
    [useFirebase]
  );

  const removeCar = useCallback(
    async (carId: string) => {
      if (!useFirebase || !user || !db) {
        setCars((prev) => prev.filter((c) => c.id !== carId));
        return;
      }
      await deleteDoc(doc(db, "cars", carId));
    },
    [useFirebase, user]
  );

  return { cars, loading, addCar, likeCar, getCarById, removeCar };
}
