import { afterEach, describe, expect, it, vi } from "vitest";
import { clearProviderDiagnostics, PROVIDER_DIAGNOSTICS_KEY } from "./diagnostics";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("provider diagnostics storage", () => {
  it("removes the diagnostics entry from local storage", () => {
    const removeItem = vi.fn();
    vi.stubGlobal("localStorage", { removeItem });

    clearProviderDiagnostics();

    expect(removeItem).toHaveBeenCalledWith(PROVIDER_DIAGNOSTICS_KEY);
  });

  it("does not throw when storage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined);

    expect(() => clearProviderDiagnostics()).not.toThrow();
  });
});
