import { useState, useEffect, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import useSWR from "swr";
import api from "@/lib/api";
import { User } from "@/app/_hooks/global-store";
import { UserProfile } from "./types";


const excludePaths = [
  "/signin",
  "/signup",
  "/forgot-password",
  "/twofa-gpage",
  "/google-auth",
  "/auth-intra",
  "/password",
  "/reset",
];

export function useLayoutData() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null | undefined>(undefined); // undefined = initial state
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [isInitializing, setIsInitializing] = useState(true);

  // Check if user has auth cookie before making request
  const hasAuthCookie = () => {
    if (typeof document === 'undefined') return false;
    return document.cookie.split(';').some(cookie => 
      cookie.trim().startsWith('access_token=') || 
      cookie.trim().startsWith('refresh_token=') ||
      cookie.trim().startsWith('session=')
    );
  };

  // Handle case where there's no auth cookie - set state immediately
  useEffect(() => {
    if (!hasAuthCookie()) {
      setUser(null);
      setIsInitializing(false);
      if (!excludePaths.includes(pathname)) {
        router.push("/signin");
      }
    }
  }, [pathname, router]);

  // SWR fetcher for current user - handles token refresh via interceptor
  const fetcher = useCallback(async () => {
    const res = await api.get("/auth/me");
    return res.data;
  }, []);

  const { isLoading, isValidating, error, mutate } = useSWR<User>(
    hasAuthCookie() ? "current-user" : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: true,
      shouldRetryOnError: false, // Don't retry on auth errors - interceptor handles refresh
      onSuccess(data) {
        setUser(data);
        setIsInitializing(false);
      },
      onError(err) {
        setUser(null);
        setIsInitializing(false);

        // Only redirect if not on an excluded path
        if (!excludePaths.includes(pathname)) {
          router.push("/signin");
        }
      },
    }
  );

  // Fetch All Users (for Right Sidebar)
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const res = await api.get("/users");
        if (res.data && Array.isArray(res.data)) {
          setUsers(res.data);
        }
      } catch (error) {
      }
    };

    // Only fetch users when we have a confirmed authenticated user
    if (user && user.id_user) {
      fetchUsers();
    }
  }, [user]);

  // Compute loading state: true during initialization or when SWR is loading
  const isLoadingState = isInitializing || isLoading;

  return {
    user,
    setUser,
    users,
    isLoading: isLoadingState,
    isValidating,
    error,
    mutate,
  };
}
