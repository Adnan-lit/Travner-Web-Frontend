/** Neutral "Image not available" tile, inlined so it never depends on another host. */
const PLACEHOLDER_SRC =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjZjBmMGYwIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNCIgZmlsbD0iIzk5OSIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZHk9Ii4zZW0iPkltYWdlIG5vdCBhdmFpbGFibGU8L3RleHQ+PC9zdmc+';

export class ImageUtil {
  static handleImageError(event: Event, _type: string = 'default'): void {
    const target = event.target as HTMLImageElement;
    // Prevent an infinite loop if the placeholder also fails
    target.onerror = null;
    target.src = PLACEHOLDER_SRC;
  }

  static getPlaceholder(_type: string = 'default'): string {
    return PLACEHOLDER_SRC;
  }
}
