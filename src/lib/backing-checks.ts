/**
 * What was found for small companies with no backer to count, so that "nothing found" is a dated statement and
 * not a gap. A named customer or partner is a relationship, not backing: it counts towards no score or stage.
 * A company here gets no row in content/smart-money.jsonl unless a real backer is found and checked.
 */

export interface BackingNote {
  /** What the row is about: a company, or the list that names it. */
  name: string;
  text: string;
  /** ISO day of the event, and where it was read. */
  date: string;
  url: string;
}

export interface BackingCheck {
  /** ISO day the sources were last looked through. */
  checkedOn: string;
  /** Named relationships and dated public facts. Empty when nothing was found. */
  notes: BackingNote[];
}

const checkedOn = '2026-12-21';

export const BACKING_CHECKS: Readonly<Record<string, BackingCheck>> = {
  SERV: { checkedOn, notes: [] },
  POWL: { checkedOn, notes: [] },
  FLNC: { checkedOn, notes: [] },
  CAMT: { checkedOn, notes: [] },
  APLD: {
    checkedOn,
    notes: [
      {
        name: 'CoreWeave',
        text: 'A customer on two data centre leases of about 15 years, not counted as backing.',
        date: '2025-06-02',
        url: 'https://ir.applieddigital.com/news-events/press-releases/detail/123/applied-digital-announces-250mw-ai-data-center-lease-with',
      },
    ],
  },
  HSAI: {
    checkedOn,
    notes: [
      {
        name: 'Nvidia',
        text: 'Chose Hesai as a lidar partner for its driving platform, which is not an investment and is not counted as backing.',
        date: '2026-01-06',
        url: 'https://www.hesaitech.com/hesai-selected-by-nvidia-as-lidar-partner-for-nvidia-drive-hyperion-10-to-enable-level-4-fleet-deployment/',
      },
      {
        name: 'US Department of Defense list',
        text: 'Named on its list of Chinese military companies.',
        date: '2026-06-10',
        url: 'https://www.federalregister.gov/documents/full_text/html/2026/06/10/2026-11571.html',
      },
      {
        name: 'US appeals court',
        text: 'Ruled on 18 August 2026 on Hesai\'s challenge to that list, as a later US notice records.',
        date: '2026-12-16',
        url: 'https://www.federalregister.gov/documents/2026/12/16/2026-25537/notice-of-removal-of-designated-chinese-military-company',
      },
    ],
  },
};
