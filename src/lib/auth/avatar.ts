/**
 * Where a person's photo is served from: their upload if they have one,
 * otherwise their Google photo, otherwise nothing (the UI shows initials).
 */
export function avatarSrc(user: { avatarId: string | null; picture: string | null }) {
  if (user.avatarId) return `/api/avatar/${user.avatarId}`
  return user.picture
}

/** Two letters from the name, or the first letter of the email. */
export function initials(name: string | null, email: string) {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase()
  if (words.length === 1) return words[0][0].toUpperCase()
  return (email[0] ?? "?").toUpperCase()
}
