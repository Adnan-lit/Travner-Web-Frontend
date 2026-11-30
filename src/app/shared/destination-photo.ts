/**
 * The six place photos shipped in /assets/images/destinations (Unsplash, credited on the landing page).
 * A card about one of these places uses its photo; anything else gets a drawn route instead of a
 * stock image, so a photo always shows the place it is captioned with.
 */
const PLACES: { slug: string; match: RegExp }[] = [
  { slug: 'coxs-bazar', match: /cox|inani|himchari/i },
  { slug: 'st-martins', match: /saint\s*martin|st\.?\s*martin/i },
  { slug: 'sundarbans', match: /sundarban|khulna|mongla/i },
  { slug: 'sylhet', match: /sylhet|sreemangal|srimangal|ratargul|jaflong|lawachara/i },
  { slug: 'bandarban', match: /bandarban|nilgiri|sajek|rangamati|khagrachari/i },
  { slug: 'dhaka', match: /dhaka|puran\s*dhaka/i },
];

/** Path of the matching photo, or null when none of the places is mentioned. */
export function destinationPhoto(...texts: (string | null | undefined)[]): string | null {
  const haystack = texts.filter(Boolean).join(' ');
  const place = PLACES.find((p) => p.match.test(haystack));
  return place ? `assets/images/destinations/${place.slug}.webp` : null;
}
