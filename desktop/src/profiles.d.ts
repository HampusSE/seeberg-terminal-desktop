declare module "*profiles.mjs" {
  export const templates: Record<string, [string, string, string]>;
  export const profiles: Record<string, { label: string }>;
}
