import { create } from "zustand";
import type { Profile } from "@/types/profile";
import { profileRepository } from "@/lib/db/repositories/profiles";
import { toast } from "@/lib/store/toasts";
import { translate } from "@/lib/i18n";
import { useUIStore } from "@/lib/store/ui";

interface ProfileState {
  profile: Profile | null;
  profiles: Profile[];
  loading: boolean;
  load: () => Promise<void>;
  save: (profile: Profile) => Promise<Profile>;
  create: (name?: string) => Promise<Profile>;
  remove: (id: string) => Promise<void>;
  setActive: (id: string) => Promise<void>;
}

export const useProfileStore = create<ProfileState>((set) => ({
  profile: null,
  profiles: [],
  loading: true,
  async load() {
    set({ loading: true });
    try {
      const [profile, profiles] = await Promise.all([
        profileRepository.getActive(),
        profileRepository.list(),
      ]);
      set({ profile, profiles, loading: false });
    } catch (error) {
      console.error("Failed to load profile", error);
      set({ loading: false });
    }
  },
  async save(profile) {
    const saved = await profileRepository.save(profile);
    set({ profile: saved, profiles: (await profileRepository.list()) });
    return saved;
  },
  async create(name) {
    const created = await profileRepository.create(name);
    const profiles = await profileRepository.list();
    set({ profile: created, profiles });
    return created;
  },
  async remove(id) {
    await profileRepository.remove(id);
    const profiles = await profileRepository.list();
    if (profiles.length === 0) {
      const created = await profileRepository.create();
      set({ profile: created, profiles: [created] });
    } else {
      await profileRepository.setActive(profiles[0]!.id);
      const profile = await profileRepository.getActive();
      set({ profile, profiles });
    }
  },
  async setActive(id) {
    await profileRepository.setActive(id);
    const profile = await profileRepository.get(id);
    set({ profile });
  },
}));

export function announceSaved() {
  const language = useUIStore.getState().language;
  toast.success(translate(language, "toast.saved"));
}

export function profileReady(profile: Profile | null): profile is Profile {
  return Boolean(profile && getProfileSignals(profile));
}

export function getProfileSignals(profile: Profile): boolean {
  const p = profile.personal;
  return Boolean(
    p.fullName.trim() &&
      (p.professionalTitle.trim() || profile.skills.length > 0) &&
      (profile.experiences.length > 0 || profile.projects.length > 0 || profile.skills.length > 0),
  );
}
