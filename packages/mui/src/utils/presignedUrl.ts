import { useCallback, useRef, useState } from "react";
import { usePresignAssetUrlsMutation } from "../api/asset";

/**
 * Returns a callback that mints a fresh presigned download url for an asset
 * location through the API.
 *
 * Presigned urls expire; when an image fetch fails with 403 the fix is to
 * ask for a new url for exactly the location that failed (never to retry
 * the rejected url, and never to append cache busting parameters -- both
 * break the signature).
 */
export function usePresignedUrlRefresher() {
  const [presignAssetUrls] = usePresignAssetUrlsMutation();

  return useCallback(
    async (location: string) => {
      const { urls } = await presignAssetUrls([location]).unwrap();
      const url = urls[location];
      if (!url) {
        throw new Error(`Unable to refresh download url for ${location}`);
      }
      return url;
    },
    [presignAssetUrls],
  );
}

/** Local previews carry their own bytes; there is nothing to re-sign. */
const isLocalUrl = (url?: string) =>
  !!url && (url.startsWith("data:") || url.startsWith("blob:"));

/**
 * State for an `<img>` src that may be a presigned download url.
 *
 * Wire `onError` to the image. When a server-issued url fails (it expired),
 * a fresh url is minted for `location` and swapped into `src`. This happens
 * at most once per location -- otherwise a permanently missing object would
 * loop between error and refresh.
 *
 * Callers own what `src` is: set it to the stored asset url when that
 * changes, or to a local preview (`data:`/`blob:`) when the user picks a
 * file. Local previews and urls without a `location` are never refreshed.
 *
 * `onError` returns true when a refresh was started, so callers can tell a
 * pending retry from a final failure.
 */
export function useRefreshableImageUrl(location?: string, initial?: string) {
  const refreshDownloadUrl = usePresignedUrlRefresher();
  const [src, setSrc] = useState<string | undefined>(initial);
  const refreshedFor = useRef<string | undefined>(undefined);

  const onError = useCallback(() => {
    if (!location || !src || isLocalUrl(src)) return false;
    if (refreshedFor.current === location) return false;
    refreshedFor.current = location;
    refreshDownloadUrl(location)
      .then(setSrc)
      .catch((err) =>
        console.error(`Unable to refresh asset url: ${JSON.stringify(err)}`),
      );
    return true;
  }, [location, src, refreshDownloadUrl]);

  return { src, setSrc, onError };
}
