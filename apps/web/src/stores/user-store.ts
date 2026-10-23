"use client";

import { create } from "zustand";
import {
  DEFAULT_USER_PROFILE,
  fileToAvatarDataUrl,
  readStoredUserProfile,
  writeStoredUserProfile,
  type UserProfile,
} from "@/lib/user-profile";

type UserState = UserProfile & {
  hydrated: boolean;
  profileModalOpen: boolean;
  hydrate: () => void;
  setDisplayName: (displayName: string) => void;
  setAvatarFromFile: (file: File) => Promise<void>;
  clearAvatar: () => void;
  openProfileModal: () => void;
  closeProfileModal: () => void;
};

function persist(partial: Partial<UserProfile>, get: () => UserState) {
  const next: UserProfile = {
    displayName: partial.displayName ?? get().displayName,
    avatarDataUrl:
      partial.avatarDataUrl !== undefined
        ? partial.avatarDataUrl
        : get().avatarDataUrl,
  };
  writeStoredUserProfile(next);
  return next;
}

export const useUserStore = create<UserState>((set, get) => ({
  ...DEFAULT_USER_PROFILE,
  hydrated: false,
  profileModalOpen: false,
  hydrate: () => {
    const profile = readStoredUserProfile();
    set({ ...profile, hydrated: true });
  },
  setDisplayName: (displayName) => {
    const next = persist({ displayName }, get);
    set(next);
  },
  setAvatarFromFile: async (file) => {
    const avatarDataUrl = await fileToAvatarDataUrl(file);
    const next = persist({ avatarDataUrl }, get);
    set(next);
  },
  clearAvatar: () => {
    const next = persist({ avatarDataUrl: null }, get);
    set(next);
  },
  openProfileModal: () => set({ profileModalOpen: true }),
  closeProfileModal: () => set({ profileModalOpen: false }),
}));
