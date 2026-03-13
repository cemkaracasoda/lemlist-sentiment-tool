/**
 * Server-side ICP (Ideal Customer Profile) reader.
 * Reads icp.txt from the project root.
 * Returns an empty string if the file is missing — callers must handle gracefully.
 */

import * as fs from "fs";
import * as path from "path";

let _cached: string | null = null;

export function readIcpText(): string {
  if (_cached !== null) return _cached;
  const candidates = [
    path.join(process.cwd(), "data", "ICP.txt"),
    path.join(process.cwd(), "data", "icp.txt"),
    path.join(process.cwd(), "icp.txt"),
  ];
  _cached = "";
  for (const p of candidates) {
    try {
      _cached = fs.readFileSync(p, "utf-8");
      break;
    } catch {
      // try next
    }
  }
  return _cached;
}

const STOP_WORDS = new Set([
  "the","and","for","are","but","not","you","all","can","had","her","was",
  "one","our","out","day","get","has","him","his","how","its","may","new",
  "now","old","see","two","way","who","boy","did","she","too","use","also",
  "with","that","this","have","from","they","will","been","when","were",
  "what","would","make","like","time","just","know","take","into","year",
  "your","good","some","could","them","than","then","now","look","only",
  "come","its","over","think","also","back","after","used","very","where",
  "much","most","want","here","well","each","these","most","want","here",
  "section","sections","important","usually","specify","normally","example",
  "associated","platforms","products","account","employee","count","level",
  "management","type","roles","reach","want","senior","people","such","when",
]);

/**
 * Extract meaningful keyword tokens from the ICP text.
 * Strips punctuation, splits on whitespace, removes stop words.
 */
export function extractIcpKeywords(icpText: string): string[] {
  if (!icpText.trim()) return [];
  const tokens = icpText
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  return [...new Set(tokens)];
}

// Words that indicate a prose sentence rather than a job title
const PROSE_PATTERN = /\b(is|are|we|to|the|want|need|should|will|type|such|also|very|normally|usually|specify|important|reach|roles|here|this|that|for|when|have|has|be|by|of|or|an)\b/i;

/**
 * Extract job title phrases from the ICP text for use as Apollo title filters.
 * Only picks lines that look like actual job titles — skips prose and section headers.
 * Returns up to maxTitles unique title strings.
 */
export function extractIcpTitles(icpText: string, maxTitles = 10): string[] {
  if (!icpText.trim()) return [];

  const titles: string[] = [];

  for (const rawLine of icpText.split(/\n/)) {
    const line = rawLine
      .replace(/\(.*?\)/g, "")  // strip parenthetical notes
      .trim();

    if (!line) continue;
    if (/^\d/.test(line)) continue;          // section headers like "5.2 Job Titles"
    if (/^[a-z]/.test(line)) continue;       // prose lines start with lowercase
    if (line.length > 45) continue;          // too long to be a job title
    if (line.includes(",")) continue;        // locations ("Alaska, US") and lists ("Senior, Manager, Director")
    if (PROSE_PATTERN.test(line)) continue;  // contains prose/sentence words

    for (const part of line.split("/")) {
      const title = part.trim();
      if (title.length < 5) continue;
      titles.push(title);
    }
  }

  return [...new Set(titles)].slice(0, maxTitles);
}
