import { projectSchema, type StudioProject } from "./model";
export const STUDIO_STORAGE_KEY = "fidgetbeatz:studio:v1";
export type RecoveryResult =
  | { status: "empty" }
  | { status: "recovered"; project: StudioProject }
  | { status: "error"; message: string };
export function recoverProject(storage: Pick<Storage, "getItem">): RecoveryResult {
  try {
    const raw = storage.getItem(STUDIO_STORAGE_KEY);
    if (raw === null) return { status: "empty" };
    const parsed = projectSchema.safeParse(JSON.parse(raw));
    if (!parsed.success)
      return {
        status: "error",
        message:
          "This local draft is damaged or uses unsupported sounds or limits. It has been preserved. Start a new project only when you are ready to replace it.",
      };
    return { status: "recovered", project: parsed.data };
  } catch {
    return {
      status: "error",
      message: "Local draft recovery is unavailable. Your existing draft has not been changed.",
    };
  }
}
export function persistProject(
  storage: Pick<Storage, "setItem">,
  project: StudioProject,
): string | null {
  try {
    storage.setItem(STUDIO_STORAGE_KEY, JSON.stringify(project));
    return null;
  } catch {
    return "Local storage is full or unavailable. Keep this page open and download your WAV before leaving; this edit may not be recovered.";
  }
}
