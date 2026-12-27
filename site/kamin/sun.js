// Солнце, луна и времена года по дате и координатам.
const D = Math.PI / 180, DAY = 864e5;
const jd = t => t / DAY + 2440587.5;
function solar(t) { // склонение (рад) и уравнение времени (мин)
  const n = jd(t) - 2451545, g = (357.529 + .98560028 * n) * D, q = 280.459 + .98564736 * n;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * D, e = 23.439 * D;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / D;
  let eq = (((q - ra) % 360) + 540) % 360 - 180;
  return { dec: Math.asin(Math.sin(e) * Math.sin(L)), eq: eq * 4 };
}
export function elevation(t, lat, lon) {
  const { dec, eq } = solar(t), min = (t % DAY + DAY) % DAY / 6e4;
  const h = ((min + eq) / 4 + lon - 180) * D;
  return Math.asin(Math.sin(lat * D) * Math.sin(dec) + Math.cos(lat * D) * Math.cos(dec) * Math.cos(h)) / D;
}
// восход и закат для местных суток, в которых лежит t
export function riseSet(t, lat, lon) {
  const d = new Date(t); const noonLocal = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime();
  const { dec, eq } = solar(noonLocal);
  let noon = Math.floor(noonLocal / DAY) * DAY + (720 - 4 * lon - eq) * 6e4;
  while (noon - noonLocal > DAY / 2) noon -= DAY; while (noonLocal - noon > DAY / 2) noon += DAY;
  const c = (Math.sin(-.833 * D) - Math.sin(lat * D) * Math.sin(dec)) / (Math.cos(lat * D) * Math.cos(dec));
  const h = Math.acos(Math.min(1, Math.max(-1, c))) / D * 4 * 6e4;
  return { rise: noon - h, set: noon + h, noon };
}
export const moonPhase = t => (((jd(t) - 2451550.1) / 29.530588853) % 1 + 1) % 1; // 0 новолуние, .5 полнолуние
const PT = [[-31, 0], [60, 0], [95, 1], [140, 1], [166, 2], [248, 2], [274, 3], [309, 3], [334, 4], [425, 4]];
export function seasonAuto(t) { // плавный переход: [зима, весна, лето, осень]
  const d = new Date(t), n = (d - new Date(d.getFullYear(), 0, 0)) / DAY; let v = 0;
  for (let i = 0; i < PT.length - 1; i++) if (n >= PT[i][0] && n <= PT[i + 1][0]) v = PT[i][1] + (PT[i + 1][1] - PT[i][1]) * (n - PT[i][0]) / (PT[i + 1][0] - PT[i][0]);
  const w = [0, 0, 0, 0], a = Math.floor(v), f = v - a; w[a % 4] += 1 - f; w[(a + 1) % 4] += f; return w;
}
