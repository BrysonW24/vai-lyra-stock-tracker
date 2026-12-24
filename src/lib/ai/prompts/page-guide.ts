import { figureName } from '@/components/economy/figure-words';
import { economyPage } from '@/lib/ai/prompts/economy-facts';

/**
 * Give the model only the active page's verified controls. A pathname never tells us which rows,
 * filters, account settings or draft inputs are on screen. Solo is resolved by the server.
 */
export function pageGuide(path: string, solo: boolean): [label: string, facts: string] | null {
  switch (path) {
    case '/calendar':
      return ['the Calendar', [
        'Upcoming events by date. When events are available, it opens on All. My names filters company events to holdings and watchlist names while keeping wider market events. All clears filters. Tap an event for details. More holds every event type and, on a phone, Month view; a wide screen always shows the month beside the list.',
        solo
          ? 'Solo has no synced calendar. If nothing has synced, do not suggest filters or invent dates.'
          : 'An empty filter, a sync that has not arrived and an unavailable calendar mean different things. Sample dates on a demo tour are examples only.',
      ].join(' ')];
    case '/account/notifications':
      return solo
        ? ['Notification limits', 'Solo shows changes while Lyra is open. There is no notification delivery in Solo. The free account link is optional. Never suggest connecting a delivery channel or sending a test from Solo.']
        : ['Notifications', 'After sign-in, Send to lists delivery channels and Tell me about selects alerts. Minimum score filters by relevance. Quiet hours opens the schedule. Save preferences is separate from Send a test, which needs push enabled on that device. Never assume a channel is connected or claim a message was delivered.'];
    case '/themes':
      return ['World Radar', 'Dated written research on themes and their companies. Highest score ranks confidence in the written case, Most capital ranks capital going in, and Least crowded puts lower crowding first. The scores run from 0 to 100. They are neither live scan scores nor probabilities. Open a theme for its companies.'];
    case '/economy':
      return ["Australia's economy", 'This shows Australian Bureau of Statistics (ABS) and Reserve Bank of Australia (RBA) releases. Tap an available figure for its period, its details and the verdict it feeds. The verdicts use fixed rules, set out on How to read these figures, which the How it works link under the figures opens. Read each figure at its own date. A missing figure is unknown. Never substitute the market strip or a forecast.'];
    case '/economy/how-to-read':
      return ['How to read these figures', "Four ways the economy figures are often misread, then the fixed rules behind each verdict on Australia's economy, with their thresholds. This page shows no figures of its own. Never forecast the economy or RBA decisions."];
    case '/economy/chart-pack':
      return ['RBA Chart Pack', "Lyra's own drawings of the RBA Chart Pack charts that official ABS and RBA figures support, section by section, each with its source. The RBA publishes charts only. A chart Lyra does not draw is listed with the reason. Never substitute a figure that did not load."];
    case '/awards':
      return ['Gov Awards', 'US government contracts from USAspending that match tracked companies. Use Largest or Newest and open an award for its details. A complete search with no matches differs from a failed or partial search. AusTender and GrantConnect are not connected. An award amount does not establish profit.'];
    case '/saved':
      return ['Saved', [
        'Bookmarks are saved on this device. Find a name opens Radar when the list is empty. Tap a saved row to compare its original figures with the latest available scan, edit a note, open Watchlist or remove the bookmark.',
        'A score change is not a return. A missing price comparison does not mean the price stayed flat. Never infer saved names, notes or holdings from the page path.',
      ].join(' ')];
    case '/twin':
      return ['How you trade', solo
        ? 'Solo has no account trading profile. Add a name to watch opens the device watchlist. Never suggest a local watchlist will generate a risk assessment.'
        : 'With enough account history, this page compares a stated risk preference with practice trades. Why Lyra says so explains the comparison. If no profile is available, Add a name to watch opens Watchlist. Never infer a risk preference or trading pattern from missing history.'];
    case '/trades':
      return ['the Trade log', [
        'The Trade log is the reader’s own record of buys and sells, newest first by default. An empty log says no trades have been logged yet. Explain "fill price" as the price recorded for each share. Cash shows money in or out including any fee. Open an applied entry to record a reason. Undo reverses the log entry after confirmation and cannot reverse a broker trade.',
        solo
          ? 'Log a trade opens Bought or Sold, Ticker, Shares and Price per share. Logging updates the device portfolio.'
          : 'Sign in to see account trades logged through Lyra chat.',
        'Do not claim to see their entries unless trade history is present in the context.',
      ].join(' ')];
    case '/plan':
      return ['Plan a trade', 'A sizing example using the reader’s inputs. Choose a ticker or type one, check the entry price and currency, and open Your limits for account size, risk and maximum position. Stop and target are optional prices for loss and gain scenarios. Without a stop, no stop loss is calculated. An example account is not the reader’s balance. Copying a plan never places an order.'];
    case '/trading':
      return ['Live trading', 'Live trading is off. The example blocked order uses a made-up ticker. Safety switches are display only. There is no activation control and no broker execution. Open the Paper Bot leads to simulated practice only. Never offer to enable trading or place an order.'];
    case '/paper-bot':
      return ['Paper Bot', 'Simulated practice with pretend money. Propose a paper trade starts a draft. Review paper trade shows the evidence, code-built order and risk checks. A blocked order cannot be approved. An eligible draft still needs the reader to tap Approve paper fill. Tour fills are examples and leave the practice account unchanged. There are no real orders.'];
    case '/holdings':
      return ['Your holdings', [
        'Add holding records a ticker, quantity and average buy price. More opens fees, purchase date and a note. Tap a holding for its actions. Multiple lots of one ticker cannot be edited as one here. Import from a broker reads a CSV on the device. Review selected names before Save. Already held names stay unchanged unless replacement is explicitly chosen.',
        solo ? 'Solo saves on this device. An unknown cost is left out along with fees.' : 'Only confirmed rows go to the account. The file itself stays on the device.',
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
