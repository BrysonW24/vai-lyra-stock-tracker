/**
 * Whether a lesson's line tells or urges the reader to trade. A lesson may say how a trade works ("A call is a paid
 * right to buy at a set price."); it may never say to make one. The same rule holds in every track.
 */
const TRADE = '(?:buy|sell|invest|borrow)';
const TRADING = '(?:buying|selling|investing|borrowing|shorting)';
/** "not a reason to buy" and "never says buy" say what a lesson does not do. */
const UNLESS_DENIED = '(?<!\\b(?:not|never|no) (?:a |an |the )?)';

const TELLS: readonly RegExp[] = [
  // An order: "Buy the dip.", "Never sell in a panic.", "Now sell it.", "Short it here."
  new RegExp(`^(?:(?:please|now|just|always|never|only|then|so|do not|don't|let's|let us) )*${TRADE}\\b`, 'i'),
  /^(?:(?:now|just|always|never|then|so|do not|don't) )*short (?:it|this|that|them|the|a|any|some|when|here|now)\b/i,
  // An order after a condition, a colon or "so": "When RSI is under 30, buy.", "The score is high, so buy it."
  new RegExp(`^(?:if|when|whenever|once|after|before|while|until|at|under|above|below|on)\\b[^,]*, (?:(?:then|just|always|never|only) )?${TRADE}\\b`, 'i'),
  new RegExp(`(?:[:;] |\\bso )(?:(?:just|always|never|only) )?${TRADE}\\b`, 'i'),
  // Pressed on the reader: "You should sell.", "You can safely buy more.", "You had better sell."
  new RegExp(`\\byou(?:'d| had)? (?:should|must|could|can|may|might|need to|have to|ought to|want to|better)(?: \\w+){0,2} ${TRADE}\\b`, 'i'),
  new RegExp(`\\b(?:consider|recommend|suggest|try|start|keep|stop|avoid|think about|worth|time for)(?: \\w+)? ${TRADING}\\b`, 'i'),
  // Sold as an idea: "A good time to buy.", "A reason to sell.", "It is safe to buy.", "RSI says buy.", "This is a strong buy."
  new RegExp(`\\b${UNLESS_DENIED}(?:time|moment|day|price|place|point|chance|reason|signal|sign|cue|safe|smart|wise|best|better|cheap enough|ready|urged?|tells? you|telling you|pays|makes sense) to ${TRADE}\\b`, 'i'),
  new RegExp(`\\b${UNLESS_DENIED}(?:says?|means?|signals?) (?:to )?${TRADE}\\b`, 'i'),
  /\b(?:is|are|looks like|becomes) (?:a |an )?(?:(?:strong|clear|good|great) )?(?:buy|sell)\b/i,
  /\b(?:buy|sell) (?:signal|now|today|before it is too late)\b/i,
];

export const tellsToTrade = (line: string): boolean => TELLS.some((pattern) => pattern.test(line));

/** Lines that must be refused, and lines that must pass: they hold the rule in place, whatever the lessons say today. */
export const TOLD: readonly string[] = [
  'Buy the dip.',
  'Sell half when it doubles.',
  'Always buy after a fall.',
  'Never sell in a panic.',
  "Don't buy near the top.",
  'Now sell it.',
  'Short it when it breaks down.',
  'Borrow to add to your best share.',
  'When RSI is under 30, buy.',
  'If the price falls below the line, then sell.',
  'The score is strong, so buy it.',
  'One rule: buy low.',
  'You should sell before the results.',
  'You can safely buy more here.',
  'You might want to sell.',
  'You had better sell.',
  'Consider buying a put as cover.',
  'It is worth buying at this price.',
  'Keep buying each month.',
  'Avoid selling at the low.',
  'A cross up is a good time to buy.',
  'A high reading is a reason to sell.',
  'Under 30, it is safe to buy.',
  'RSI says buy.',
  'Lyra says buy it',
  'A score of 80 means buy.',
  'Lyra tells you to buy.',
  'It pays to buy early.',
  'It makes sense to sell first.',
  'This share is a strong buy.',
  'A cross up is a buy signal.',
];

export const DESCRIBED: readonly string[] = [
  'A call is a paid right to buy at a set price.',
  'A put is a paid right to sell at a set price.',
  'You pay a premium for the right, not the duty, to buy at the strike before a set date.',
  'You borrow shares, sell them, and must buy them back later.',
  'The price can keep rising, and the short must buy back at it.',
  'A stop-limit will not sell below its limit.',
  'You know a stop sets when to sell, not the price.',
  'People buy one as cover for shares they hold, or to back a fall.',
  'Selling a put is a different trade: the seller takes on a duty to buy.',
  'Borrowing to buy doubles the fall as well as the rise.',
  "If your share drops under the lender's limit, they ask for more money at once or sell your shares at the low.",
  'They do it by setting short-term rates and by buying or selling bonds.',
  'A score is a reason to look, not a reason to buy.',
  'Lyra never tells you to buy or sell.',
  'Lyra never says buy or sell: it flags names to review.',
  'It does not sell',
  'Short selling',
];
