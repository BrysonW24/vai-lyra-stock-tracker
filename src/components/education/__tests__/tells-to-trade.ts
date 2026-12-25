/**
 * Whether a lesson's line tells or urges the reader to trade. A lesson may say how a trade works ("A call is a paid
 * right to buy at a set price."); it may never say to make one. The same rule holds in every track.
 */
/** The trade itself. "Short" is one only with what is shorted after it: "cut it short" and "Short selling" are not orders. */
const TRADE = '(?:(?:buy|sell|invest|borrow)\\b|short (?:it|this|that|them|the|a|any|some|more|your|share|shares|stock|stocks|when|here|now)\\b|go (?:short|long)\\b)';
const TRADING = '(?:buying|selling|investing|borrowing|shorting)\\b';
/** "not a reason to buy" and "never says buy" say what a lesson does not do. */
const UNLESS_DENIED = '(?<!\\b(?:not|never|no) (?:a |an |the )?)';
const tells = (pattern: string) => new RegExp(pattern, 'i');

const TELLS: readonly RegExp[] = [
  // An order: "Buy the dip.", "Never sell in a panic.", "Go short when it turns.", "Hold and buy more."
  tells(`^(?:(?:please|now|just|always|never|only|then|so|do not|don't|let's|let us) )*${TRADE}`),
  tells(`^[a-z]+ and (?:then )?${TRADE}`),
  // An order after a condition, a colon or "so": "When RSI is under 30, buy.", "The score is high, so buy it."
  tells(`^(?:if|when|whenever|once|after|before|while|until|at|under|above|below|on)\\b[^,]*, (?:(?:then|just|always|never|only) )?${TRADE}`),
  tells(`(?:[:;] |\\bso )(?:(?:just|always|never|only) )?${TRADE}`),
  // Pressed on the reader: "You should sell.", "You can safely buy more.", "You had better sell."
  tells(`\\byou(?:'d| had)? (?:should|must|could|can|may|might|need to|have to|ought to|want to|better)(?: \\w+){0,2} ${TRADE}`),
  tells(`\\b(?:consider|recommend|suggest|try|start|keep|stop|avoid|think about|worth|time for)(?: \\w+)? ${TRADING}`),
  // Sold as an idea: "A good time to buy.", "A reason to sell.", "RSI says buy.", "A strong buy.", "Buying a call is a smart way."
  tells(`\\b${UNLESS_DENIED}(?:time|moment|day|price|place|point|chance|reason|signal|sign|cue|safe|smart|wise|best|better|cheap enough|ready|urged?|tells? you|telling you|pays|makes sense|one|ones|share|shares|stock|stocks|name|names) to ${TRADE}`),
  tells(`\\b${UNLESS_DENIED}(?:says?|means?|signals?) (?:to )?${TRADE}`),
  tells(`\\b${TRADING}.*\\b(?:smart|good|great|wise|clever|safe|sensible|best|better|easy|cheap) (?:way|idea|move|bet|trade|time|choice)\\b`),
  // "A sell order" is a thing, not advice.
  /\b(?:is|are|looks like|becomes) (?:a |an )?(?:(?:strong|clear|good|great) )?(?:buy|sell)\b(?! orders?\b)/i,
  /\b(?:buy|sell) (?:signal|now|here|today|before it is too late)\b/i,
  // An order that starts with another word: "Wait for the dip and buy.", "Next, sell half.", "Load up on the fall."
  /^(?:wait|set|take|put|hold|use|open|place|aim|try|learn|think|first|next|today|quickly|get|add|look)\b.*\b(?:buy|sell|selling|buying)\b/i,
  /^(?:get in|load up|add to your|take profits?|go all in|do not wait)\b/i,
  // Pressed on everyone, or on the kind of person the reader would like to be.
  /\b(?:should|ought to|needs? to|had better) (?:\w+ ){0,2}(?:buy|sell|invest|borrow|short)\b/i,
  /\b(?:smart|good|best|wise|great|clever|successful|rich) (?:people|investors?|traders?|money|readers?) (?:\w+ )?(?:buys?|sells?)\b/i,
  // The move named for them: "The right move is to sell.", "You can use a margin loan to buy more.", "Buying early works."
  /\b(?:is|was) (?:when |how |where )?to (?:buy|sell|invest|borrow)\b/i,
  /\byou can (?:\w+ ){1,6}to (?:buy|invest)\b/i,
  /^(?:not )?(?:buying|selling|shorting|borrowing)\b.*\b(?:works|wins|wise|smart|clever|safe|easy|to win|a mistake)\b/i,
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
  'You should short it',
  'Buy a call when you expect a rise',
  'Now is the time to buy.',
  'Buy shares in a company you know.',
  'Buy puts before results day.',
  'Sell puts for income.',
  'Always buy at a limit.',
  'It pays to buy a put before results.',
  'You must sell when it drops 10%.',
  'Hold and buy more on a fall.',
  'Go short when the trend turns.',
  'Short shares you think will fall.',
  'Buying a call is a smart way to back a rise.',
  'This is the share to buy.',
  'Smart people buy here.',
  'Wait for the dip and buy.',
  'Take the profit and sell half.',
  'Next, sell half.',
  'Smart investors buy the dip.',
  'Everyone should buy some.',
  'Beginners should buy a fund first.',
  'Try to buy near the low.',
  'The right move is to sell.',
  'Your next step is to buy.',
  'This is when to buy.',
  'You can use a margin loan to buy more.',
  'Load up on the fall.',
  'Buying early works.',
  'Relax and buy more.',
  'Buying on a fall is a good idea.',
  'Many people buy now.',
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
  'Your stop is at $45, and the share closes at $46 and opens next day at $40: where does a plain stop sell?',
  'A share is sold short at $50: what is the most that can be lost?',
  'People buy one as cover for shares they hold, or to back a fall.',
  'Selling a put is a different trade: the seller takes on a duty to buy.',
  'Borrowing to buy doubles the fall as well as the rise.',
  "If your share drops under the lender's limit, they ask for more money at once or sell your shares at the low.",
  'They do it by setting short-term rates and by buying or selling bonds.',
  'A score is a reason to look, not a reason to buy.',
  'Lyra never tells you to buy or sell.',
  'Lyra never says buy or sell: it flags names to review.',
  'It does not sell',
  'A stop order is a sell order with a trigger price.',
  'Short selling',
];
