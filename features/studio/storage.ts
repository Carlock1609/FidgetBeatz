import { projectSchema, type StudioProject } from "./model";
/**
 * Versioned Studio draft key, isolated from existing soundboard profile storage.
 */
export const STUDIO_STORAGE_KEY = "fidgetbeatz:studio:v1";
/**
 * Recovery outcome that distinguishes an empty slot from preserved unsupported or damaged data.
 */
export type RecoveryResult =
  | { status: "empty" }
  | { status: "recovered"; project: StudioProject }
  | { status: "error"; message: string };
/**
 * Read and validate an editable draft without writing or deleting stored data.
 *
 * @remarks
 * Malformed JSON, unsupported versions or limits, missing sounds and unavailable storage
 * produce an error result. The controller decides when explicit replacement is allowed.
 * @param storage - Storage reader used to retrieve the versioned Studio draft.
 */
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
/**
 * Attempt to save a committed draft without throwing storage errors into the UI.
 *
 * @remarks
 * The caller must prevent this write while unsupported recovery data is being preserved.
 * Pending takes and undo history are not part of the serialized project.
 * @param storage - Storage writer receiving the versioned draft.
 * @param project - Valid committed editable project.
 * @returns Null on success, otherwise a user-facing warning that in-memory edits may not recover.
 */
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
