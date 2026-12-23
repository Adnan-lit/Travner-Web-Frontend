import { MediaFile } from '../services/media.service';

/** Whether a post's file is shown as a photo or played as a video. */
export type MediaKind = 'image' | 'video';

/** Extensions of the videos the server accepts, and of other web video formats. */
const VIDEO_FILE = /\.(mp4|m4v|webm|ogv|mov|avi|wmv)(?:[?#]|$)/i;

/**
 * The server's content type decides. Without one, the link's file extension does, and a link with no
 * extension, like an upload's /api/media/{id}, is shown as a photo, as the edit page shows it.
 */
export function mediaKind(url: string, contentType?: string | null): MediaKind {
  if (contentType) {
    return contentType.startsWith('video/') ? 'video' : 'image';
  }
  return VIDEO_FILE.test(url) ? 'video' : 'image';
}

/** The server lists a post's photos in upload order; this puts them in the order of the post's own links. */
export function inPostOrder(media: MediaFile[], mediaUrls: string[] | undefined): MediaFile[] {
  const urls = mediaUrls ?? [];
  const position = (item: MediaFile): number => {
    const index = urls.findIndex((url) => url?.includes(item.id));
    return index < 0 ? urls.length : index;
  };
  return [...media].sort((a, b) => position(a) - position(b));
}
