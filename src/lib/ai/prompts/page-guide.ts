import { figureName } from '@/components/economy/figure-words';
import { economyPage } from '@/lib/ai/prompts/economy-facts';

/**
 * Who is reading. `account` is signed in. `visitor` is looking around the main site without an account, so what they
 * save stays on the device and account pages ask them to sign in. `solo` is a copy of Lyra with no accounts at all.
 * No page opens for anyone else: middleware sends them to sign in.
 */
export type PageReader = 'account' | 'visitor' | 'solo';

/**
 * Give the model only the active page's verified controls. A pathname never tells us which rows,
 * filters, account settings or draft inputs are on screen. The server works out who is reading, and only
 * a visitor is ever told to sign in.
 */
export function pageGuide(path: string, reader: PageReader): [label: string, facts: string] | null {
  const solo = reader === 'solo';
  const visitor = reader === 'visitor';
  switch (path) {
    case '/calendar':
      return ['the Calendar', [
        'Upcoming events by date. When events are available, it opens on All. My names filters company events to holdings and watchlist names while keeping wider market events. All clears filters. Tap an event for details. More holds every event type and, on a phone, Month view; a wide screen always shows the month beside the list.',
        solo
          ? 'My names reads the holdings and watchlist on this device. The public Solo site shows the main Lyra site’s dates; another copy of Solo has no calendar and says so. If no dates have loaded, do not suggest filters or invent dates.'
          : visitor
            ? 'My names needs an account here: it does not read the names a visitor keeps on this device. An empty filter, a sync that has not arrived and an unavailable calendar mean different things.'
            : 'An empty filter, a sync that has not arrived and an unavailable calendar mean different things. Sample dates on a demo tour are examples only.',
      ].join(' ')];
    case '/account/notifications':
      return solo
        ? ['Notification limits', 'Solo shows changes while Lyra is open. There is no notification delivery in Solo. The free account link is optional. Never suggest connecting a delivery channel or sending a test from Solo.']
        : ['Notifications', [
            ...(visitor ? ['The reader is looking around without an account, so these settings are switched off until they sign in or create an account.'] : []),
            'Send to lists delivery channels and Tell me about selects alerts. How many chooses more or fewer alerts by score. Quiet hours opens the schedule. Save keeps the settings and is separate from Send a test, which needs push enabled on that device. An account set to briefings only shows fewer of these. Never assume a channel is connected or claim a message was delivered.',
          ].join(' ')];
    case '/themes':
      return ['World Radar', 'Dated written research on themes and their companies. Highest score ranks confidence in the written case, Most capital ranks capital going in, and Least crowded puts lower crowding first. The scores run from 0 to 100. They are neither live scan scores nor probabilities. Open a theme for its companies.'];
    case '/economy':
      return ["Australia's economy", 'This shows Australian Bureau of Statistics (ABS) and Reserve Bank of Australia (RBA) releases. Tap an available figure for its period, its details and the verdict it feeds. The verdicts use fixed rules, set out on How to read these figures, which the How to read these link under the figures opens. Read each figure at its own date. A missing figure is unknown. Never substitute the market strip or a forecast.'];
    case '/economy/how-to-read':
      return ['How to read these figures', "Four ways the economy figures are often misread, then the fixed rules behind each verdict on Australia's economy, with their thresholds. This page shows no figures of its own. Never forecast the economy or RBA decisions."];
    case '/economy/chart-pack':
      return ['RBA Chart Pack', "Lyra's own drawings of the RBA Chart Pack charts that official ABS and RBA figures support, section by section, each with its source. The RBA publishes charts only. A chart Lyra does not draw is listed with the reason. Never substitute a figure that did not load."];
    case '/awards':
      return ['Gov Awards', 'US government contracts from USAspending that match tracked companies. Use Largest or Newest and open an award for its details. A complete search with no matches differs from a failed or partial search. AusTender and GrantConnect are not connected. An award amount does not establish profit.'];
    case '/goal':
      return ['Your goal', "The road to the reader's own goal: past stretches of the US share market as long as the goal is away, replayed from what they have now. The count is of stretches that overlap, so never call it a chance, odds or a forecast. The band is where the middle 8 in 10 stood. Tax, fees and the currency are left out, and a few names can swing much further than the market."];
    case '/goal/pictures':
      return ['Your goal in six pictures', "Six cards, each one figure, one picture and one line: growth on growth, adding each month or all at once, what fees take, one share or many, how often the US share market's years fell, and its long-run average. Cards 1 to 4 are arithmetic on the reader's own goal and holdings, or on an example when they have no goal. The market cards are whole past years of US shares in US dollars. None of it is a forecast. The two limits are the reader's own answers: never suggest a figure for either."];
    case '/goal/set':
      return ['Set a goal', 'Four boxes: a dollar target or a growth rate, a date, what they have now and what they add each month. The answer is arithmetic on those four, never a forecast. Never say a goal is good or bad, or what to buy to reach it.'];
    case '/test-an-idea':
      return ['Test an idea', "Four cards on one page: the reader's real goal against its path, today's idea with what past setups like it did one by one, their pretend trades under way, and whether the newest one beat its index fund; the goal is real money and the trades are pretend money, so never mix the two, never turn the counts into a rate or a chance, and never tell the reader to buy or sell."];
    case '/goal/message':
      return ['Goal message', "One goal message as it was sent, and what its company's price did after it. The price, the reasons and the risks are the message's own, for the day they were said, and are not today's. The past setups are a count with its limit, never a chance or a forecast. A move since then is before dividends and costs. Never say the idea was right or wrong, or what to buy or sell."];
    case '/goal/why':
      return ['Why you are ahead or behind', "What the reader's path to their goal assumed since it started, beside what happened: what they said they added each month, and what each share did since that day, at today's exchange rate. A month not answered is not in what they added: never say it was missed. What is left over is shown as Everything else, and Lyra does not know its cause. The market is shown beside their shares and is never the cause. Being behind is not a fault and never a reason to buy or sell. A share with no first price stops the sum and is named. Never guess it."];
    case '/saved':
      return ['Saved', [
        'Bookmarks are saved on this device. Find a name opens Radar when the list is empty. Tap a saved row to compare its original figures with the latest available scan, edit a note, add the name to Watchlist or remove the bookmark.',
        'A score change is not a return. A missing price comparison does not mean the price stayed flat. Never infer saved names, notes or holdings from the page path.',
      ].join(' ')];
    case '/twin':
      return ['How you trade', solo
        ? 'Solo has no account trading profile. Add a name to watch opens the device watchlist. Never suggest a local watchlist will generate a risk assessment.'
        : visitor
          ? 'This page needs an account. A visitor sees Sign in to see how you trade, and nothing else. Never infer a risk preference or trading pattern.'
          : 'With enough account history, this page compares a stated risk preference with practice trades. Why Lyra says so explains the comparison. While Lyra is still learning, Add a name to watch opens Watchlist. If the profile could not be loaded, the page offers Try again. Never infer a risk preference or trading pattern from missing history.'];
    case '/trades':
      return ['the Trade log', [
        'The Trade log is the reader’s own record of buys and sells, newest first by default. An empty log says no trades have been logged yet. Explain "fill price" as the price recorded for each share. Cash shows money in or out including any fee. Open an applied entry to record a reason. Undo reverses the log entry after confirmation and cannot reverse a broker trade.',
        reader === 'account'
          ? 'The reader is signed in. This page has no form to log a trade. They log a buy or a sale they made by telling Lyra in chat, then confirming the card, and it then appears here. A sale needs the shares sold and the price of each, typed like "I sold 10 shares of NVDA at $180". Logging records what they did and places no order.'
          : 'Log a trade opens Bought or Sold, Ticker, Shares and Price per share. Logging updates the device portfolio. The log is kept on this device, with no sign-in needed.',
        'Do not claim to see their entries unless trade history is present in the context.',
      ].join(' ')];
    case '/plan':
      return ['Plan a trade', 'A sizing example using the reader’s inputs. Choose a ticker or type one, check the entry price and currency, and open Your limits for account size, risk and maximum position. Stop and target are optional prices for loss and gain scenarios. Without a stop, no stop loss is calculated. An example account is not the reader’s balance. Copying a plan never places an order.'];
    case '/trading':
      return ['Live trading', 'Live trading is off. The example blocked order uses a made-up ticker. Safety switches are display only. There is no activation control and no broker execution. Open the Paper Bot leads to simulated practice only. Never offer to enable trading or place an order.'];
    case '/paper-bot':
      return ['Paper Bot', [
        'Simulated practice with pretend money, on a page headed Practice account. Propose a practice trade starts a draft. Review practice trade shows the evidence, code-built order and risk checks. A blocked order cannot be approved. An eligible draft still needs the reader to tap Approve practice fill. Tour fills are examples and leave the practice account unchanged. There are no real orders.',
        ...(visitor ? ['A visitor is not signed in, so a fill made now is not saved. Saving one needs an account.'] : []),
        ...(solo ? ['Solo keeps practice fills only while its server is running, so they can disappear.'] : []),
      ].join(' ')];
    case '/holdings':
      return ['Your holdings', [
        'Add holding records a ticker, quantity and average buy price. More opens fees, purchase date and a note. Tap a holding for its actions. Multiple lots of one ticker cannot be edited as one here. Import from a broker reads a CSV, Excel or PDF file on the device. Review selected names before Save. Already held names stay unchanged unless replacement is explicitly chosen.',
        solo
          ? 'Solo saves on this device. An unknown cost is left out along with fees.'
          : visitor
            ? 'A visitor’s holdings are saved on this device, not to an account. An unknown cost is left out along with fees.'
            : 'Only confirmed rows go to the account. The file itself stays on the device.',
        'Do not ask for a broker statement or infer a position from a draft.',
      ].join(' ')];
    default: {
      const figure = economyPage(path);
      if (!figure) return null;
      return [`${figureName(figure)}, one figure of Australia's economy`, [
        'One official figure from the Australian Bureau of Statistics (ABS) or the Reserve Bank of Australia (RBA), on its own page: the figure and its change, a chart and The parts, which also shows when the next figures come when an official date is held.',
        'What this measures opens the definition and the release. What this means, on a figure that feeds a verdict, opens the answer, its related figures and their sources.',
        'Read each figure at its own date. A missing figure is unknown. Never forecast the economy or RBA decisions.',
      ].join(' ')];
    }
  }
}
