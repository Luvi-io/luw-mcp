import { useScene } from "@pascal-app/core";

/** The plugins the project has on in Luw Studio, by id. */
export const installed = (): string[] => useScene.getState().installedPlugins ?? [];

/** Turns plugins on in the project, as installing them in Studio does; returns those that were off. */
export function turnOn(ids: readonly string[]): string[] {
  const on = installed();
  const missing = [...new Set(ids)].filter((id) => !on.includes(id));
  if (missing.length > 0) useScene.getState().setInstalledPlugins([...on, ...missing], { explicit: true });
  return missing;
}
