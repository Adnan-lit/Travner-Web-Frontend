/**
 * Marketplace categories. The value is what is stored on the product (the API filters by exact
 * value), the label is what people read, the icon stands in when a product has no photo.
 */
export const PRODUCT_CATEGORIES = [
  { value: 'gear', label: 'Travel gear', icon: 'fa-suitcase-rolling' },
  { value: 'clothing', label: 'Clothing', icon: 'fa-shirt' },
  { value: 'crafts', label: 'Crafts', icon: 'fa-palette' },
  { value: 'food', label: 'Food and tea', icon: 'fa-mug-hot' },
  { value: 'books', label: 'Books and maps', icon: 'fa-book-open' },
  { value: 'electronics', label: 'Electronics', icon: 'fa-plug' },
  { value: 'other', label: 'Other', icon: 'fa-box' },
] as const;

export function categoryLabel(value: string | null | undefined): string {
  const match = PRODUCT_CATEGORIES.find((c) => c.value === value?.toLowerCase());
  return match?.label ?? (value ? value.charAt(0).toUpperCase() + value.slice(1) : '');
}

export function categoryIcon(value: string | null | undefined): string {
  return PRODUCT_CATEGORIES.find((c) => c.value === value?.toLowerCase())?.icon ?? 'fa-box';
}
