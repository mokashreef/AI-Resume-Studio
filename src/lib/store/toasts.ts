import { create } from "zustand";
import { newId } from "@/lib/db/helpers";

export type ToastKind = "success" | "error" | "info";

export interface Toast {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
}

interface ToastState {
  toasts: Toast[];
  push: (toast: Omit<Toast, "id">) => string;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (toast) => {
    const id = newId("toast");
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }].slice(-4) }));
    window.setTimeout(() => {
      set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
    }, 5200);
    return id;
  },
  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) })),
}));

export const toast = {
  success(title: string, description?: string) {
    useToastStore.getState().push({ kind: "success", title, description });
  },
  error(title: string, description?: string) {
    useToastStore.getState().push({ kind: "error", title, description });
  },
  info(title: string, description?: string) {
    useToastStore.getState().push({ kind: "info", title, description });
  },
};
