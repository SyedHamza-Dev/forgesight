/**
 * What the AI wrote, made quick to read. Only for display: nothing is added or reworded, the whole
 * sentence stays one click away, and a sentence this does not understand is shown as it is.
 */

const capital = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);
const withoutStop = (text: string) => text.replace(/\.$/, "");

/**
 * A sentence without what the page already says around it: "Possible:" and "Unknown:" stand in the
 * headings, and the sources behind IDs such as "(P4)" are listed by name.
 */
export function tidySentence(text: string): string {
  const plain = text
    .replace(/^(possible|unknown)\s*:\s*/i, "")
    .replace(/\s*\((?:[A-Z]\d+(?:,\s*| and )?)+\)/g, "")
    .trim();
  return capital(plain) || text;
}

/** "Possible causes of high oil temperature: ...", "Possible cause: ...", "Possible: ...". */
const OPENING =
  /^(?:an?(?:other)? |one )?possible(?: (?:causes?|reasons?)(?: (?:of|for) ([^:]+?))?)?(?::| includes?\b| are\b| is\b)\s*/i;
/** A clause that explains the idea before it, and is no idea of its own. */
const EXPLAINS = "as|so|which|because|since|causing|leading|resulting|possibly|probably|due|for example|such as|but|while|when|if";
const EXPLANATION = new RegExp(`, (?:${EXPLAINS})\\b.*$`, "i");
/** In an item of a list. Longer ones are sentences that happen to have commas. */
const MOST_WORDS = 12;
/** Shortened, these could say the opposite. */
const NEGATED = /\b(?:not|no|never|without|unlikely|rather|except)\b|n't\b/i;
const CAUSE = /^.*\b(?:due to|because of|caused by)\s+(?!the fact\b|this\b|that\b|it\b|these\b|those\b)/i;
const MAY_HAVE =
  /^the (?:compressor|machine) (?:may|might|could) (?:have|be experiencing|be suffering from)\s+(?!been\b|run\b|had\b|lost\b|become\b|\w+ed\b)/i;
/** "An air leak" is found faster as "Air leak". Not where a whole clause follows. */
const ARTICLE = /^an? (?!.*\b(?:is|are|was|were|may|might|could|can|has|have|causes?)\b)/i;
const named = (idea: string) => capital(idea.replace(ARTICLE, ""));

export const THE_ALERT = "The alert";

/**
 * The ideas in a sentence about possible reasons. Such sentences begin alike and differ at the end,
 * so only the difference is kept: "The compressor is under load continuously, possibly due to a
 * leak or valve fault." is "Leak or valve fault". A sentence that lists three or more causes
 * becomes a list.
 */
export function ideasIn(text: string): { about: string | null; ideas: string[] } {
  const sentence = withoutStop(text.replace(/\s*\((?:see [^)]*|(?:[A-Z]\d+(?:,\s*| and )?)+)\)/g, "").trim());
  const opening = OPENING.exec(sentence);
  const said = capital(opening ? sentence.slice(opening[0].length) : sentence);
  // "High windows" are the detectors' word for an alert.
  const about = opening?.[1] ? (/alert|window|score/i.test(opening[1]) ? THE_ALERT : capital(opening[1])) : null;
  const parts = said.split(/,\s*(?:(?:or|and)\s+)?/i);
  const explains = new RegExp(`^(?:${EXPLAINS})\\b`, "i");
  if (opening && parts.length >= 3 && parts.every((part) => part.split(" ").length <= MOST_WORDS && !explains.test(part))) {
    return { about, ideas: parts.map(named) };
  }
  if (NEGATED.test(said)) return { about, ideas: [said] };
  const start = CAUSE.exec(said) ?? MAY_HAVE.exec(said);
  const idea = start ? said.slice(start[0].length).replace(EXPLANATION, "") : said;
  // "an air leak or be under load ...": cut there, it would not be a phrase.
  if (/\b(?:or|and) (?:be|is|was|has|have)\b/i.test(idea)) return { about, ideas: [said] };
  return { about, ideas: [opening || start ? named(idea) : idea] };
}

/** The documents and the language model use these words; the rest of the app uses plainer ones. */
const WORDS: [found: RegExp, word: string, meaning: string][] = [
  [/\bunder load\b/i, "under load", "pumping"],
  [/\bload share\b/i, "load share", "the time spent pumping"],
  [/\breservoirs?\b/i, "reservoir", "the air tank"],
];

/** The words in these texts that need a translation. */
export function wordsUsed(texts: string[]): { word: string; meaning: string }[] {
  return WORDS.filter(([found]) => texts.some((text) => found.test(text))).map(([, word, meaning]) => ({ word, meaning }));
}
