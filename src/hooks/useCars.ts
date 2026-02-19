"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isConfigured } from "@/lib/firebase";
import {
  subscribeCars,
  createCar,
  toggleLike,
  getCar as firestoreGetCar,
  getUser,
  createOrUpdateUser,
  clearUserDisplayCar,
  syncUserProfileReferences,
} from "@/lib/firestore";
import { deleteDoc, doc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { mockCars } from "@/lib/mock-data";
import type { Car } from "@/types";

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(errorMessage)), timeoutMs);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export function useCars() {
  const { user, isDemoMode, loading: authLoading, isFirebaseConfigured } = useAuth();
  const [cars, setCars] = useState<Car[]>([]);
  const [loading, setLoading] = useState(true);
  const useFirebase = isConfigured && isFirebaseConfigured && !isDemoMode && !!user;
  const useMockData = isDemoMode || !isFirebaseConfigured;

  useEffect(() => {
    if (authLoading && isFirebaseConfigured && !isDemoMode) {
      return;
    }

    if (useMockData) {
      const timer = setTimeout(() => {
        setCars(mockCars);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    if (!user) {
      const timer = setTimeout(() => {
        setCars([]);
        setLoading(false);
      }, 0);
      return () => clearTimeout(timer);
    }

    const unsub = subscribeCars((newCars) => {
      setCars(newCars);
      setLoading(false);
    });
    return () => unsub();
  }, [authLoading, isFirebaseConfigured, isDemoMode, useMockData, user, useFirebase]);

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
      const createdRef = await withTimeout(
        createCar({
          ownerId: user.uid,
          ownerName: user.displayName || "User",
          ownerPhoto: user.photoURL || "",
          ...data,
        }),
        20000,
        "Car submission timed out. Check network and Firestore rules."
      );
      try {
        const profile = await getUser(user.uid);
        if (!profile?.displayCar) {
          const displayCar = {
            make: data.make,
            model: data.model,
            year: data.year,
            carId: createdRef.id,
          };
          await createOrUpdateUser(user.uid, {
            displayCar,
          });
          await syncUserProfileReferences(user.uid, { displayCar });
        }
      } catch {
        // Flair auto-selection is best effort.
      }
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
      return toggleLike("cars", carId, user.uid, {
        userName: user.displayName || "User",
        userPhoto: user.photoURL || "",
      });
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
      try {
        const profile = await getUser(user.uid);
        if (profile?.displayCar?.carId === carId) {
          await clearUserDisplayCar(user.uid);
          await syncUserProfileReferences(user.uid, { displayCar: null });
        }
      } catch {
        // Ignore profile cleanup failures; still proceed with delete.
      }
      await deleteDoc(doc(db, "cars", carId));
    },
    [useFirebase, user]
  );

  return { cars, loading, addCar, likeCar, getCarById, removeCar };
}
