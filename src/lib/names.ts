/** Names for foremen and helpers. Made up and generic on purpose: nobody real, nobody famous. */

const FOREMEN = [
  "Big Sal", "Dusty", "Marge", "Hank", "Rhonda", "Moose", "Sarge", "Deb", "Tank", "Boomer",
  "Gus", "Bev", "Knuckles", "Ma Kettle", "Rocco", "Brick", "Dolores", "Stan", "Patty", "Duke",
  "Big Lou", "Vern", "Gloria", "Mack", "Bertha", "Sully", "Rosa", "Butch", "Nadia", "Chief",
];

const HELPERS = [
  "Kevin", "Gary", "Brenda", "Dale", "Todd", "Kyle", "Trish", "Earl", "Darnell", "Pedro",
  "Yusuf", "Mei", "Priya", "Sven", "Olga", "Chad", "Brad", "Steve", "Doug", "Wanda",
  "Lenny", "Carl", "Tina", "Ravi", "Ingrid", "Marco", "Fatima", "Kenji", "Lars", "Agnes",
  "Barry", "Cheryl", "Dwayne", "Esther", "Floyd", "Gail", "Hector", "Irma", "Jojo", "Keith",
  "Lorna", "Milo", "Nell", "Otis", "Pam", "Quincy", "Rufus", "Shirley", "Tariq", "Ursula",
  "Vince", "Walt", "Xena", "Yolanda", "Zeke", "Nico", "Ama", "Bao", "Chidi", "Dmitri",
];

const SUFFIXES = ["Jr.", "II", "III", "IV", "V"];

/** A random name from the pool that nobody in `taken` has; when the pool runs out, "Kevin II". */
export function pickName(pool: readonly string[], taken: Iterable<string>, random: () => number = Math.random): string {
  const used = new Set(taken);
  const free = pool.filter((n) => !used.has(n));
  if (free.length) return free[Math.floor(random() * free.length)]!;
  const base = pool[Math.floor(random() * pool.length)]!;
  const suffix = SUFFIXES.find((s) => !used.has(`${base} ${s}`));
  return suffix ? `${base} ${suffix}` : `${base} ${used.size + 1}`;
}

export const foremanName = (taken: Iterable<string> = []) => pickName(FOREMEN, taken);
export const helperName = (taken: Iterable<string> = []) => pickName(HELPERS, taken);

/** Saves from before names had a four-digit number, shown as "#4417". */
export const helperTag = (badge: string) => (/^\d+$/.test(badge) ? `#${badge}` : badge);

/** How to call whoever runs the order: "Foreman Rosa", or a team PM bot by its own name. */
export const bossTag = (badge: string, team: boolean) => (team ? badge : `Foreman ${badge}`);
