import { MediaFile } from '../services/media.service';

/** The server lists a post's photos in upload order; this puts them in the order of the post's own links. */
export function inPostOrder(media: MediaFile[], mediaUrls: string[] | undefined): MediaFile[] {
  const urls = mediaUrls ?? [];
  const position = (item: MediaFile): number => {
    const index = urls.findIndex((url) => url?.includes(item.id));
    return index < 0 ? urls.length : index;
  };
  return [...media].sort((a, b) => position(a) - position(b));
}
