// The world outside follows the real season: blossom in spring, green in
// summer, red and gold in autumn, snow in winter. Meteorological seasons for
// the northern hemisphere (Japan, Germany): whole months, so December is
// already winter.
//
// For a look at another season: add ?season=spring|summer|autumn|winter to the URL.

export const SEASONS = ["spring", "summer", "autumn", "winter"];

export function seasonFor(date = new Date()) {
  const m = date.getMonth(); // 0 = January
  if (m >= 2 && m <= 4) return "spring";
  if (m >= 5 && m <= 7) return "summer";
  if (m >= 8 && m <= 10) return "autumn";
  return "winter";
}

function pickSeason() {
  try {
    const asked = new URLSearchParams(window.location.search).get("season");
    if (SEASONS.includes(asked)) return asked;
  } catch {
    // no window (build tools): fall through to the date
  }
  return seasonFor();
}

// read once when the page loads: the season does not change while someone looks
export const SEASON = pickSeason();

// Christmas time, from 1 December to Epiphany (6 January), the way the tree
// stays up in Germany. Only in a winter world (a summer preview in December
// gets no Christmas tree). ?christmas=1 / ?christmas=0 forces it on or off.
export function isChristmasTime(date = new Date()) {
  const m = date.getMonth();
  return m === 11 || (m === 0 && date.getDate() <= 6);
}

function pickChristmas() {
  try {
    const asked = new URLSearchParams(window.location.search).get("christmas");
    if (asked === "1") return true;
    if (asked === "0") return false;
  } catch {
    // no window: go by the date
  }
  return SEASON === "winter" && isChristmasTime();
}

export const CHRISTMAS = pickChristmas();

// pick a value for the current season: bySeason({ spring: a, winter: b, ... }),
// spring is the fallback for any season left out
export const bySeason = (values) => (SEASON in values ? values[SEASON] : values.spring);
