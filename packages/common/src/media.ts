/** Media kinds an asset's data may hold. */
export type MediaKind = "image" | "video";

/** Extensions of stored asset data that is video. */
export const VIDEO_EXTENSIONS = ["mp4"];

/**
 * Whether a stored asset location (`public/<user>/assets/<id>.<ext>`) holds
 * video. The API derives the extension from the content type at commit, so
 * the extension is the kind.
 */
export function isVideoLocation(location?: string | null): boolean {
    const ext = location?.split(".").pop()?.toLowerCase();
    return !!ext && VIDEO_EXTENSIONS.includes(ext);
}

/** Whether a picked file (or any mime type) is video. */
export function isVideoType(type?: string | null): boolean {
    return !!type && type.startsWith("video/");
}
