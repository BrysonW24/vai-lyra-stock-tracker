# "Who runs it" card - measure before any build

Status: measure only. Nothing is built and no table, job or page changes. Read 24 December 2026 from Wikidata's public query service and the Wikimedia Commons API (both free, no key), for the 99 names in that day's scan.

## Verdict

**Do not build the card on Wikidata alone.** It names a chief executive for 67 of the 99, and at least 8 of those 67 are the wrong person today. A card that shows a former boss with a photo is worse than no card.

**It is worth building if the name comes from a second source that agrees**, with Wikidata supplying only the photo, the LinkedIn id and the Wikipedia link. The likely second source is one main already reads: the company's own SEC filings. That check has not been measured yet and is the next step.

## 1. What was read, and how a match is guarded

The property numbers were checked against Wikidata: P169 chief executive officer, P580 start time, P582 end time, P18 image, P6634 LinkedIn personal profile ID, P414 stock exchange, P249 ticker symbol.

A company is matched by its listing: exchange (Nasdaq or NYSE) with the ticker on that listing. Matching on the ticker alone is not safe, and neither is this on its own:

| Guard | Why, from this read |
| --- | --- |
| Skip a listing that has an end date | Old listings keep their ticker |
| Exactly one company may claim the ticker; otherwise show nothing | 6 of 99 tickers had two claimants. "S" returned Sprint beside SentinelOne, with Sprint's former boss. "SNOW" returned a ski resort company |
| The person must be a human, on a statement with no end date and not marked deprecated | Removes former holders that are recorded properly |
| Exactly one current holder; otherwise show nothing | One company listed two |
| The name must agree with a second source | The guards above cannot catch a holder nobody has updated (section 2) |

## 2. Coverage, as counts of the 99

| Fact | Count |
| --- | --- |
| Company matched by exchange and ticker | 97 |
| Has an English Wikipedia article | 91 |
| Exactly one current chief executive listed | 67 |
| No chief executive listed | 29 |
| ... with a start date | 51 |
| ... with a photo on Commons | 49 |
| ... with a LinkedIn profile id | 29 |

**Spot check against each company's own site or SEC filing: 11 names, 3 right, 7 stale, 1 wrong person.**

| Company | Wikidata says | Own source says | Verdict |
| --- | --- | --- | --- |
| Apple | new holder from 1 Sep 2026 (no English name) | John Ternus, 1 Sep 2026 | right, name missing |
| Nvidia | Jensen Huang, 23 Nov 2026 | reinstated 23 Nov 2026 | right |
| Workday | Aneel Bhusri, 9 Feb 2026 | returned 9 Feb 2026 | right |
| Cognizant | Francisco D'Souza | Ravi Kumar S, since Jan 2023 | stale |
| Intel | Michelle Johnston Holthaus | Lip-Bu Tan, since Mar 2025 | stale |
| PayPal | Dan Schulman | Enrique Lores, since Mar 2026 | stale |
| Snowflake | Frank Slootman | Sridhar Ramaswamy, since Feb 2024 | stale |
| Synopsys | Aart de Geus | Sassine Ghazi, since Jan 2024 | stale |
| Microchip | Ganesh Moorthy | Steve Sanghi, since Nov 2024 | stale |
| Wolfspeed | Gregg Lowe | Robert Feurle, since May 2025 | stale |
| SentinelOne | Marcelo Claure (Sprint's) | Tomer Weingarten | wrong company |

The 11 were not a random sample: eight were picked because they looked out of date and three because they had changed this year. So the fair reading is a floor, not a rate: **at least 8 of the 67 (12%) are wrong**, and the true figure is unknown and likely higher. The three recent changes were all correct, so Wikidata is quick on famous companies and slow on the rest. Four of the stale ones had a photo, so a photo is no sign the name is current.

Start dates need care too: Nvidia's and Workday's are the date of a return, not of first taking the job.

## 3. Photo licences and credit

All 48 distinct photos were read from Commons. Every one is freely licensed and names its author.

| Licence | Files | Credit needed |
| --- | --- | --- |
| CC BY 2.0, 3.0, 4.0 | 24 | Author, licence name with link, link to the file page |
| CC BY-SA 2.0, 3.0, 4.0 | 20 | The same |
| "Attribution" | 1 | Author |
| Public domain, CC0 | 3 | None required; credit anyway for consistency |

Credit line under each photo: `Photo: <author>, <licence>, via Wikimedia Commons`, linking to the file page, plus "cropped" when the card crops it to a circle (the licences ask that changes are noted). The licence and author must be read with the photo each time, and a photo whose licence cannot be read or is not on the free list is not shown. Initials are shown in its place. Never a photo from LinkedIn or a company site.

## 4. Where the facts would live, and the cost

- **One row a company in one small new table**, about 100 rows of about 0.5 kB: under 0.1 MB, flat. Columns: symbol, the person's name and Wikidata id, start date, Commons file name, licence, author, LinkedIn id, Wikipedia link, the source link for each fact, and the day read. Public business facts only, nothing else about the person. It needs one migration number from Lyra-comms.
- **No image is stored.** The card loads the photo from Commons at thumbnail size. The app's image and content-security settings would need the Commons host allowed.
- **Refresh weekly**: one query to Wikidata and two to Commons. Wikidata's query service was limiting callers to one request a minute during this read (an outage on its side), so the job must send one request and keep last week's rows if it fails.
- **No LinkedIn id (38 of the 67):** a link to a LinkedIn search for the name and company, opened by the reader. Lyra never reads LinkedIn.
- **Joining to share trades:** `insider_buys` stores the SEC's number for the buyer, not a name, so the join needs the person's SEC number, which Wikidata does not carry. The ticker page's live Form 4 reader does see names and titles.

## Next step, before any build

Measure the second source for the same 99: how many have a recent SEC filing that names the chief executive (Form 4 carries the officer's title and SEC number; the annual proxy names the chief executive), and for how many that name agrees with Wikidata. That one read gives the true count of cards that could be shown, and the SEC number for the share-trade join. Foreign filers (ASML, TSM, ARM, SPOT, NBIS and similar) file no Form 4 and would get no card on this rule.

If fewer than about half the 99 pass both sources, the recommendation is to build nothing.

## What could not be confirmed

- The true stale rate: the spot check was aimed, not random.
- Seven of the eleven "own source" answers come from search summaries of the company or SEC page, not the page itself; Apple, Nvidia, Workday and SentinelOne were opened.
- ASX names were not read. Wikidata's coverage of smaller Australian companies is likely thinner.
- Whether cropping to a circle counts as a change under each licence; the page assumes it does and says "cropped".
