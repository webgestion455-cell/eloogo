import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import type { Workspace } from '@/src/lib/data';
import { getWorkspaces } from '@/src/lib/data';
import { useAuth } from '@/src/providers/auth-provider';

type WorkspaceContextValue = {
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  isLoading: boolean;
  error: Error | null;
  selectWorkspace: (id: string) => void;
  refreshWorkspaces: () => Promise<void>;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [savedWorkspaceId, setSavedWorkspaceId] = useState<string | null>(null);
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);
  const storageKey = user ? `eloogo:active-workspace:${user.id}` : null;

  const workspaceQuery = useQuery({
    queryKey: ['workspaces', user?.id],
    queryFn: () => getWorkspaces(user!.id),
    enabled: Boolean(user?.id),
    staleTime: 30_000,
  });

  useEffect(() => {
    let active = true;
    setPreferenceLoaded(false);
    if (!storageKey) {
      setSavedWorkspaceId(null);
      setPreferenceLoaded(true);
      return () => {
        active = false;
      };
    }
    void AsyncStorage.getItem(storageKey)
      .then((value) => {
        if (active) setSavedWorkspaceId(value);
      })
      .catch(() => {
        if (active) setSavedWorkspaceId(null);
      })
      .finally(() => {
        if (active) setPreferenceLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [storageKey]);

  const workspaces = workspaceQuery.data ?? [];
  const activeWorkspace =
    workspaces.find((workspace) => workspace.id === savedWorkspaceId) ??
    workspaces[0] ??
    null;

  const selectWorkspace = useCallback(
    (id: string) => {
      setSavedWorkspaceId(id);
      if (storageKey) {
        void AsyncStorage.setItem(storageKey, id).catch(() => undefined);
      }
    },
    [storageKey],
  );

  const refreshWorkspaces = useCallback(async () => {
    await workspaceQuery.refetch();
  }, [workspaceQuery]);

  const value = useMemo(
    () => ({
      workspaces,
      activeWorkspace,
      isLoading:
        Boolean(user) &&
        (workspaceQuery.isLoading || !preferenceLoaded),
      error: workspaceQuery.error
        ? workspaceQuery.error instanceof Error
          ? workspaceQuery.error
          : new Error('Impossible de charger vos espaces.')
        : null,
      selectWorkspace,
      refreshWorkspaces,
    }),
    [
      workspaces,
      activeWorkspace,
      user,
      workspaceQuery.isLoading,
      workspaceQuery.error,
      preferenceLoaded,
      selectWorkspace,
      refreshWorkspaces,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error(
      'useWorkspace doit être utilisé dans WorkspaceProvider.',
    );
  }
  return context;
}
