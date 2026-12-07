/**
 * The one table of media formats an asset's data may be stored as. Content
 * types, stored extensions and the image/video split are all derived from it
 * (here, in the API and in the UI), so supporting a format is a one-line
 * change.
 */
export const MEDIA_FORMATS = [
    { type: "image/png", ext: "png", kind: "image" },
    { type: "image/jpeg", ext: "jpg", kind: "image" },
    { type: "image/webp", ext: "webp", kind: "image" },
    { type: "video/mp4", ext: "mp4", kind: "video" },
    { type: "video/webm", ext: "webm", kind: "video" },
] as const;

/** Content types an asset's data may be uploaded as. */
export const ASSET_CONTENT_TYPES: string[] = MEDIA_FORMATS.map((f) => f.type);

/** The image only subset of ASSET_CONTENT_TYPES. */
export const IMAGE_CONTENT_TYPES: string[] = MEDIA_FORMATS.filter(
    (f) => f.kind === "image",
).map((f) => f.type);

/** The video only subset of ASSET_CONTENT_TYPES. */
export const VIDEO_CONTENT_TYPES: string[] = MEDIA_FORMATS.filter(
    (f) => f.kind === "video",
).map((f) => f.type);

/** Extensions of stored asset data that is video. */
export const VIDEO_EXTENSIONS: string[] = MEDIA_FORMATS.filter(
    (f) => f.kind === "video",
).map((f) => f.ext);

/** The stored extension for a content type (undefined if unsupported). */
export function extensionForContentType(type: string): string | undefined {
    return MEDIA_FORMATS.find((f) => f.type === type)?.ext;
}
