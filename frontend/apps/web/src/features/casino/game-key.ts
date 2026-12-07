/** i18n key of a game, from its module slug. */
export function gameKey(slug: string) {
  return slug.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}
