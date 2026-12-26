import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { themeFacts, type FactFund, type FactPerson, type FactRow } from './types';

/**
 * Cybersecurity's facts, as gathered and read on 25 December 2026 and approved by the founder that day.
 * Copied from CYBERSECURITY-FACTS.md beside the drawing; a figure with no source there is not here.
 *
 * Kept apart on purpose: what customers spend, and what crime costs. Left out on purpose: the "trillions
 * lost to cybercrime" figure, the "millions of unfilled jobs" line, and spending by kind, whose only free
 * table counts something wider. Gartner and IDC count different things, so both show and nothing is averaged.
 */
const PEOPLE = [
  { name: 'Nikesh Arora', company: 'Palo Alto Networks', role: 'Chief since 2018', symbol: 'PANW', from: ['paloalto-people'] },
  { name: 'Ken Xie', company: 'Fortinet', role: 'Founder and chief', symbol: 'FTNT', from: ['fortinet-people'] },
  { name: 'Nadav Zafrir', company: 'Check Point', role: 'Chief since December 2024', symbol: 'CHKP', from: ['checkpoint-people'] },
  { name: 'George Kurtz', company: 'CrowdStrike', role: 'Founder and chief', symbol: 'CRWD', from: ['crowdstrike-people'] },
  { name: 'Jay Chaudhry', company: 'Zscaler', role: 'Founder and chief', symbol: 'ZS', from: ['zscaler-people'] },
  { name: 'Matthew Prince', company: 'Cloudflare', role: 'Co-founder and chief', symbol: 'NET', from: ['cloudflare-people'] },
  { name: 'Assaf Rappaport', company: 'Wiz, owned by Google', role: 'Chief', from: ['wiz-people', 'wiz-done'] },
  { name: 'Chuck Robbins', company: 'Cisco', role: 'Chief since July 2015', symbol: 'CSCO', from: ['cisco-people'] },
  { name: 'Todd McKinnon', company: 'Okta', role: 'Co-founder and chief', symbol: 'OKTA', from: ['okta-people'] },
  { name: 'Tomer Weingarten', company: 'SentinelOne', role: 'Chief', symbol: 'S', from: ['sentinelone-people'] },
  { name: 'Bipul Sinha', company: 'Rubrik', role: 'Co-founder and chief', symbol: 'RBRK', from: ['rubrik-people'] },
  { name: 'Hayete Gallot', company: 'Microsoft, security only', role: 'Head of security, named February 2026', symbol: 'MSFT', from: ['microsoft-people'] },
] as const satisfies readonly FactPerson<string>[];

const FUNDS = [
  {
    code: 'HACK', exchange: 'ASX', name: 'Betashares Global Cybersecurity', costPct: 0.67, companies: 45, topFivePct: 42, holdingsOn: '23 Dec', from: ['hack-asx'],
    largest: [{ name: 'Cisco', pct: 9.1 }, { name: 'Broadcom', pct: 8.4 }, { name: 'Palo Alto', pct: 8.4 }, { name: 'Cloudflare', pct: 8.1 }, { name: 'CrowdStrike', pct: 7.5 }],
  },
  {
    code: 'HACK', exchange: 'US', name: 'Amplify Cybersecurity', costPct: 0.6, companies: 25, topFivePct: 32, holdingsOn: '24 Dec', from: ['hack-us'],
    largest: [{ name: 'Broadcom', pct: 8 }, { name: 'Cisco', pct: 7 }, { name: 'Palo Alto', pct: 6.3 }, { name: 'Fortinet', pct: 5.7 }, { name: 'CrowdStrike', pct: 5.3 }],
  },
  {
    code: 'BUGG', exchange: 'ASX', name: 'Global X Cybersecurity', costPct: 0.47, companies: 34, topFivePct: 33, holdingsOn: '24 Dec', from: ['bugg'],
    largest: [{ name: 'Fortinet', pct: 7 }, { name: 'Cloudflare', pct: 6.9 }, { name: 'Palo Alto', pct: 6.8 }, { name: 'Zscaler', pct: 6.1 }, { name: 'Okta', pct: 5.8 }],
  },
  {
    code: 'CIBR', exchange: 'US', name: 'First Trust Nasdaq Cybersecurity', costPct: 0.58, companies: 45, topFivePct: 41, holdingsOn: '23 Dec', from: ['cibr'],
    largest: [{ name: 'Cisco', pct: 9.1 }, { name: 'Broadcom', pct: 8.4 }, { name: 'Palo Alto', pct: 8.4 }, { name: 'Cloudflare', pct: 8.1 }, { name: 'CrowdStrike', pct: 7.5 }],
  },
  {
    code: 'IHAK', exchange: 'US', name: 'iShares Cybersecurity and Tech', costPct: 0.47, companies: 39, topFivePct: 22, holdingsOn: '23 Dec', from: ['ihak'],
    largest: [{ name: 'BlackBerry', pct: 4.7 }, { name: 'Rubrik', pct: 4.4 }, { name: 'F5', pct: 4.3 }, { name: 'Fortinet', pct: 4.3 }, { name: 'Akamai', pct: 4.1 }],
  },
  {
    code: 'SPAM', exchange: 'US', name: 'Themes Cybersecurity', costPct: 0.35, companies: 35, topFivePct: 27, holdingsOn: '24 Dec', from: ['spam'],
    largest: [{ name: 'Netskope', pct: 6.5 }, { name: 'BlackBerry', pct: 5.5 }, { name: 'Check Point', pct: 5.2 }, { name: 'Tenable', pct: 5.2 }, { name: 'SentinelOne', pct: 5 }],
  },
] as const satisfies readonly FactFund<string>[];

/** Largest first. A deal that is only agreed says so on every line that names it. */
const DEALS = [
  { title: 'Zscaler', second: 'By CrowdStrike, paid in shares', value: 'US$43.9B', tag: { label: 'Not finished', kind: 'caution' }, from: ['zscaler-deal'] },
  { title: 'Wiz', second: 'By Google, March 2026', value: 'US$32B', tag: { label: 'Finished', kind: 'good' }, from: ['wiz-deal', 'wiz-done'] },
  { title: 'CyberArk', second: 'By Palo Alto, February 2026', value: 'US$25B', tag: { label: 'Finished', kind: 'good' }, from: ['cyberark-deal', 'cyberark-done'] },
  { title: 'Armis', second: 'By ServiceNow, April 2026', value: 'US$7.75B', tag: { label: 'Finished', kind: 'good' }, from: ['armis-deal'] },
  { title: 'Varonis', second: 'By Proofpoint', value: 'US$6.3B', tag: { label: 'Not finished', kind: 'caution' }, from: ['varonis-deal'] },
  { title: 'Dragos, runZero, NetRise', second: 'By Accenture, most of Dragos', value: 'US$4.175B', tag: { label: 'Finished', kind: 'good' }, from: ['accenture-deals'] },
  { title: 'Securiti AI', second: 'By Veeam, December 2025', value: 'US$1.725B', tag: { label: 'Finished', kind: 'good' }, from: ['securiti-deal'] },
] as const satisfies readonly FactRow<string>[];

export const cybersecurity = themeFacts({
  slug: 'cybersecurity',
  icon: 'lock',
  checked: '2026-12-25',
  sources: {
    'cisa-what': { name: 'CISA', url: 'https://www.cisa.gov/news-events/news/what-cybersecurity', dated: '1 February 2021' },
    'nist-what': { name: 'NIST', url: 'https://csrc.nist.gov/glossary/term/cybersecurity', dated: 'no date on the page' },
    'gartner-2025': { name: 'Gartner, July 2025', url: 'https://techdirectory.sg/insights/cybersecurity-market-outlook-2026', dated: 'forecast for 2026', how: 'reprinted' },
    'omdia': { name: 'Omdia', url: 'https://softwarestrategiesblog.com/2026/11/09/cybersecurity-spending-forecasts-2027-compared-gartner-idc-forrester-omdia/', dated: '9 November 2026', how: 'second-hand' },
    'crowdstrike-services': { name: 'CrowdStrike, on its service', url: 'https://www.crowdstrike.com/en-us/services/falcon-complete-next-gen-mdr/', dated: 'no date on the page' },
    'fortinet-firewall': { name: 'Fortinet, on firewalls', url: 'https://www.fortinet.com/resources/cyberglossary/firewall', dated: 'no date on the page' },
    'okta-sign-in': { name: 'Okta, on sign-in', url: 'https://www.okta.com/products/single-sign-on/', dated: 'no date on the page' },
    'wiz-cloud': { name: 'Wiz, on cloud', url: 'https://www.wiz.io/academy/cloud-security/what-is-cloud-security', dated: '27 August 2026' },
    'crowdstrike-devices': { name: 'CrowdStrike, on laptops and servers', url: 'https://www.crowdstrike.com/en-us/cybersecurity-101/endpoint-security/endpoint-detection-and-response-edr/', dated: '7 January 2025' },
    'proofpoint-email': { name: 'Proofpoint, on email', url: 'https://www.proofpoint.com/us/threat-reference/email-security', dated: 'no date on the page' },
    'microsoft-watching': { name: 'Microsoft, on watching', url: 'https://www.microsoft.com/en-us/security/business/siem-and-xdr/microsoft-sentinel', dated: 'no date on the page' },
    'veeam-backup': { name: 'Veeam, on backup', url: 'https://www.veeam.com/products/veeam-data-platform.html', dated: 'no date on the page' },
    'idc-2026': { name: 'IDC, 2026 spending', url: 'https://www.idc.com/resource-center/blog/security-budgets-are-up-ceos-still-rank-it-their-top-tech-risk/', dated: '28 October 2026' },
    'idc-guide': { name: 'IDC, spending by place', url: 'https://www.idc.com/?p=110094', dated: '3 March 2026' },
    'gartner-australia': { name: 'Gartner, Australia', url: 'https://prwire.com.au/pr/127406/gartner-forecasts-information-security-spending-in-australia-to-reach-over-7-5-billion-in-2026', dated: '16 March 2026' },
    'asd-2026': { name: 'Australian Signals Directorate, yearly report', url: 'https://www.cyber.gov.au/sites/default/files/2026-10/Annual%20Cyber%20Threat%20Report%202025-26.pdf', dated: 'July 2025 to June 2026' },
    'fbi-2025': { name: 'FBI, internet crime report', url: 'https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf', dated: 'report for 2025' },
    'gartner-2030': { name: 'Gartner, September 2026', url: 'https://softwarestrategiesblog.com/2026/10/05/gartner-3q26-information-security-forecast-post-quantum-firewalls-2030/', dated: '5 October 2026', how: 'second-hand' },
    'idc-2030': { name: 'IDC, 2030 spending', url: 'https://www.idc.com/events/become-a-sponsor/it-security/', dated: 'no date on the page' },
    'us-order': { name: 'White House order', url: 'https://www.whitehouse.gov/presidential-actions/2026/06/securing-the-nation-against-advanced-cryptographic-attacks/', dated: '22 June 2026' },
    'asd-codes': { name: 'Australian Signals Directorate, on new codes', url: 'https://www.cyber.gov.au/sites/default/files/2025-09/Planning%20for%20post-quantum%20cryptography%20%28September%202025%29.pdf', dated: 'September 2025' },
    'nist-codes': { name: 'NIST, on old codes', url: 'https://nvlpubs.nist.gov/nistpubs/ir/2026/NIST.IR.8547.pdf', dated: 'October 2026' },
    'gartner-2024': { name: 'Gartner, August 2024', url: 'https://www.nationthailand.com/blogs/business/tech/40041487', dated: 'August 2024', how: 'news report' },
    'fortinet-accounts': { name: 'Fortinet accounts', url: 'https://www.stocktitan.net/news/FTNT/fortinet-reports-strong-fourth-quarter-and-full-year-2025-financial-2cktnv2seaca.html', dated: 'year to 31 December 2025', how: 'reprinted' },
    'checkpoint-accounts': { name: 'Check Point accounts', url: 'https://www.checkpoint.com/downloads/investor/check-point-software-fourth-quarter-fy-2025-financial-results.pdf?v=1.1', dated: 'year to 31 December 2025' },
    'cisco-accounts': { name: 'Cisco accounts', url: 'https://newsroom.cisco.com/c/r/newsroom/en/us/a/y2026/m08/cisco-reports-fourth-quarter-earnings.html', dated: 'year to 25 July 2026' },
    'paloalto-accounts': { name: 'Palo Alto Networks accounts', url: 'https://www.prnewswire.com/news-releases/palo-alto-networks-reports-fiscal-fourth-quarter-and-fiscal-year-2026-financial-results-302866744.html', dated: 'year to 31 July 2026' },
    'qualys-accounts': { name: 'Qualys accounts', url: 'https://www.prnewswire.com/news-releases/qualys-announces-fourth-quarter-and-full-year-2025-financial-results-302680676.html', dated: 'year to 31 December 2025' },
    'rapid7-accounts': { name: 'Rapid7 accounts', url: 'https://www.stocktitan.net/news/RPD/rapid7-announces-fourth-quarter-and-full-year-2025-financial-2gn6cc02ojev.html', dated: 'year to 31 December 2025', how: 'reprinted' },
    'tenable-accounts': { name: 'Tenable accounts', url: 'https://www.stocktitan.net/news/TENB/tenable-announces-fourth-quarter-and-full-year-2025-financial-7ztmed760q6u.html', dated: 'year to 31 December 2025', how: 'reprinted' },
    'okta-accounts': { name: 'Okta accounts', url: 'https://www.stocktitan.net/news/OKTA/okta-announces-fourth-quarter-and-fiscal-year-2026-financial-6szzbpopokp4.html', dated: 'year to 31 January 2026', how: 'reprinted' },
    'crowdstrike-accounts': { name: 'CrowdStrike accounts', url: 'https://www.stocktitan.net/news/CRWD/crowd-strike-reports-fourth-quarter-and-fiscal-year-2026-financial-jgz0ss6uhbl1.html', dated: 'year to 31 January 2026', how: 'reprinted' },
    'sentinelone-accounts': { name: 'SentinelOne accounts', url: 'https://www.stocktitan.net/news/S/sentinel-one-announces-fourth-quarter-and-fiscal-year-2026-financial-608ds6glaf6g.html', dated: 'year to 31 January 2026', how: 'reprinted' },
    'zscaler-accounts': { name: 'Zscaler accounts', url: 'https://www.stocktitan.net/news/ZS/zscaler-announces-strong-fourth-quarter-and-fiscal-2026-financial-tlojnwbor1z4.html', dated: 'year to 31 July 2026', how: 'reprinted' },
    'cloudflare-accounts': { name: 'Cloudflare accounts', url: 'https://www.stocktitan.net/news/NET/cloudflare-announces-fourth-quarter-and-fiscal-year-2025-financial-38zef6va56tg.html', dated: 'year to 31 December 2025', how: 'reprinted' },
    'rubrik-accounts': { name: 'Rubrik accounts', url: 'https://www.stocktitan.net/news/RBRK/rubrik-reports-fourth-quarter-and-fiscal-year-2026-financial-gje7efzxhahx.html', dated: 'year to 31 January 2026', how: 'reprinted' },
    'varonis-accounts': { name: 'Varonis accounts', url: 'https://www.stocktitan.net/news/VRNS/varonis-announces-fourth-quarter-2025-and-full-year-2025-financial-70v7b04bguy9.html', dated: 'year to 31 December 2025', how: 'reprinted' },
    'ncc-accounts': { name: 'NCC Group results', url: 'https://www.nccgroup.com/media/g3nhjiqv/ncc_group_rns_fy26_audited_results_101226.pdf', dated: 'year to 30 September 2026' },
    'techpartner': { name: 'TechPartner', url: 'https://www.techpartner.news/news/australian-cyber-stocks-extend-rally-as-investors-bet-on-advanced-encryption-demand-630944', dated: '7 December 2026', how: 'news report' },
    'paloalto-people': { name: 'Palo Alto Networks, its leaders', url: 'https://www.paloaltonetworks.com/about-us/management', dated: 'no date on the page' },
    'fortinet-people': { name: 'Fortinet, its leaders', url: 'https://www.fortinet.com/corporate/about-us/executive-management', dated: 'no date on the page' },
    'checkpoint-people': { name: 'Check Point, its leaders', url: 'https://www.checkpoint.com/about-us/leadership/', dated: 'no date on the page' },
    'crowdstrike-people': { name: 'CrowdStrike, its leaders', url: 'https://www.crowdstrike.com/en-us/about-us/executive-team/', dated: 'no date on the page' },
    'zscaler-people': { name: 'Zscaler, its leaders', url: 'https://www.zscaler.com/company/leadership', dated: 'no date on the page' },
    'cloudflare-people': { name: 'Cloudflare', url: 'https://www.cloudflare.com/press/press-releases/2026/cloudflare-announces-fourth-quarter-and-fiscal-year-2025-financial-results/', dated: '10 February 2026' },
    'wiz-people': { name: 'Wiz, its leaders', url: 'https://www.wiz.io/about', dated: 'no date on the page' },
    'cisco-people': { name: 'Cisco, its leaders', url: 'https://newsroom.cisco.com/c/r/newsroom/en/us/executives.html', dated: 'no date on the page' },
    'okta-people': { name: 'Okta, its leaders', url: 'https://www.okta.com/company/leadership/', dated: 'no date on the page' },
    'sentinelone-people': { name: 'SentinelOne', url: 'https://www.stocktitan.net/news/S/sentinel-one-announces-third-quarter-fiscal-year-2027-financial-w1mv74oo1pl1.html', dated: 'December 2026', how: 'reprinted' },
    'rubrik-people': { name: 'Rubrik', url: 'https://www.stocktitan.net/news/RBRK/rubrik-reports-third-quarter-fiscal-year-2027-financial-appdclf7dbed.html', dated: '30 November 2026', how: 'reprinted' },
    'microsoft-people': { name: 'Microsoft', url: 'https://blogs.microsoft.com/blog/2026/02/04/updates-in-two-of-our-core-priorities/', dated: '4 February 2026' },
    'hack-asx': { name: 'Betashares, HACK', url: 'https://www.betashares.com.au/fund/global-cybersecurity-etf/', dated: '23 December 2026' },
    'bugg': { name: 'Global X, BUGG', url: 'https://www.globalxetfs.com.au/funds/bugg/', dated: '24 December 2026' },
    'cibr': { name: 'First Trust, CIBR', url: 'https://www.ftportfolios.com/Retail/Etf/EtfSummary.aspx?Ticker=CIBR', dated: '23 December 2026' },
    'hack-us': { name: 'Amplify, HACK', url: 'https://amplifyetfs.com/hack/', dated: '24 December 2026' },
    'ihak': { name: 'iShares, IHAK', url: 'https://www.ishares.com/us/products/307352/ishares-cybersecurity-and-tech-etf', dated: '23 December 2026' },
    'spam': { name: 'Themes, SPAM', url: 'https://themesetfs.com/etfs/spam', dated: '24 December 2026' },
    'zscaler-deal': { name: 'CrowdStrike, on Zscaler', url: 'https://www.crowdstrike.com/en-us/press-releases/crowdstrike-to-acquire-zscaler-bringing-network-security-and-zero-trust-to-the-falcon-platform/', dated: '23 November 2026' },
    'wiz-deal': { name: 'Google, on agreeing to buy Wiz', url: 'https://www.prnewswire.com/news-releases/google-announces-agreement-to-acquire-wiz-302404500.html', dated: '18 March 2025' },
    'wiz-done': { name: 'Google, on finishing Wiz', url: 'https://www.googlecloudpresscorner.com/2026-03-11-Google-Completes-Acquisition-of-Wiz', dated: '11 March 2026' },
    'cyberark-deal': { name: 'Palo Alto Networks, on agreeing to buy CyberArk', url: 'https://www.paloaltonetworks.com/company/press/2025/palo-alto-networks-announces-agreement-to-acquire-cyberark--the-identity-security-leader', dated: '30 July 2025' },
    'cyberark-done': { name: 'Palo Alto Networks, on finishing CyberArk', url: 'https://www.paloaltonetworks.com/company/press/2026/palo-alto-networks-completes-acquisition-of-cyberark-to-secure-the-ai-era', dated: '11 February 2026' },
    'armis-deal': { name: 'ServiceNow, on Armis', url: 'https://www.stocktitan.net/news/NOW/service-now-completes-armis-acquisition-closing-the-gap-between-mmozb1agzgx6.html', dated: '20 April 2026', how: 'reprinted' },
    'varonis-deal': { name: 'Proofpoint, on Varonis', url: 'https://www.proofpoint.com/us/newsroom/press-releases/proofpoint-acquire-varonis-creating-global-leader-data-and-ai-security', dated: '15 October 2026' },
    'accenture-deals': { name: 'Accenture, on Dragos, runZero and NetRise', url: 'https://newsroom.accenture.com/news/2026/accenture-to-strengthen-critical-infrastructure-defense-with-end-to-end-cybersecurity-platform-in-age-of-ai-driven-cyber-threats-and-geopolitical-risk', dated: '18 June 2026, with a later note' },
    'securiti-deal': { name: 'SecurityBrief, on Securiti AI', url: 'https://securitybrief.co.uk/story/veeam-completes-usd-1-725b-ai-security-takeover', dated: '17 December 2025', how: 'news report' },
    'cyera-dec': { name: 'Cyera', url: 'https://www.cyera.com/press-releases/cyera-raises-1-billion-to-deliver-the-intelligent-platform-needed-to-secure-the-agentic-enterprise', dated: '16 December 2026' },
    'cyera-jun': { name: 'Cyera', url: 'https://www.cyera.com/press-releases/cyera-raises-600-million-at-12-billion-valuation-to-continue-building-the-trust-layer-for-the-ai-era', dated: '10 June 2026' },
    'cyera-2025': { name: 'Cyera', url: 'https://www.cyera.com/press-releases/ai-native-security-leader-cyera-doubles-customer-base-in-six-months-reaching-6-billion-valuation', dated: '11 June 2025' },
    'saviynt': { name: 'Saviynt', url: 'https://saviynt.com/press-release/saviynt-raises-700m-in-kkr-led-round-to-establish-identity-security-as-the-foundation-for-the-ai-era', dated: '9 December 2025' },
    'reliaquest': { name: 'EQT, on ReliaQuest', url: 'https://www.prnewswire.com/news-releases/eqt-leads-funding-round-exceeding-usd-500-million-in-reliaquest-a-leader-in-ai-powered-security-operations-302416247.html', dated: '31 March 2025' },
    'island': { name: 'Island', url: 'https://www.island.io/press/island-announces-400-million-series-f-bringing-valuation-to-6-4-billion', dated: '24 September 2026' },
    'pinpoint-2025': { name: 'Pinpoint Search Group, 2025', url: 'https://pinpointsearchgroup.com/2025-cyber-security-vendor-funding-report/', dated: 'rounds in 2025' },
    'pinpoint-2026': { name: 'Pinpoint Search Group, 2026', url: 'https://pinpointsearchgroup.com/cyber-security-vendor-funding-report-q3-2026/', dated: 'January to September 2026' },
    'australia-money': { name: 'Australian minister', url: 'https://minister.homeaffairs.gov.au/TonyBurke/Pages/securing-our-future-horizon-2-of-the-australian-cyber-security-strategy.aspx', dated: '11 June 2026' },
    'us-money': { name: 'US Homeland Security', url: 'https://www.dhs.gov/sites/default/files/2026-04/26_0403_ocfo-budget-cisa.pdf', dated: 'April 2026' },
    'uk-money': { name: 'UK National Cyber Action Plan', url: 'https://assets.publishing.service.gov.uk/media/6b19270b7bccb8c5459df365/National_Cyber_Action_Plan_2026_CP1733.pdf', dated: 'December 2026' },
    'eu-money': { name: 'EU cyber centre', url: 'https://cybersecurity-centre.europa.eu/document/download/635bef58-71dc-40f3-838c-05fd83d84c1f_en?filename=DEP+amd+3+to+be+replaced.pdf', dated: 'July 2026' },
    'microsoft-outage': { name: 'Microsoft, on the faulty update', url: 'https://blogs.microsoft.com/blog/2024/07/20/helping-our-customers-through-the-crowdstrike-outage/', dated: '20 July 2024' },
    'f5': { name: 'F5', url: 'https://www.f5.com/company/blog/lessons-we-are-learning-from-our-security-incident', dated: '22 October 2025' },
    'sonicwall': { name: 'SonicWall', url: 'https://www.sonicwall.com/support/notices/mysonicwall-cloud-backup-file-incident/kA1VN0000000RoD0AU', dated: '8 October 2025' },
    'rapid7-fall': { name: 'Rapid7, second quarter', url: 'https://s29.q4cdn.com/157304370/files/doc_news/Rapid7-Announces-Second-Quarter-2026-Financial-Results-2026.pdf', dated: '10 August 2026' },
    'site-flaws': { name: 'CISA, flaws under attack', url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog', dated: 'kept up to date' },
    'site-asd': { name: 'Australian Signals Directorate', url: 'https://www.cyber.gov.au', dated: 'kept up to date' },
    'site-fbi': { name: 'FBI, internet crime', url: 'https://www.ic3.gov', dated: 'kept up to date' },
    'site-nvd': { name: 'US list of known flaws', url: 'https://nvd.nist.gov/vuln/data-feeds', dated: 'kept up to date' },
    'site-oaic': { name: 'Australian privacy regulator', url: 'https://www.oaic.gov.au', dated: 'kept up to date' },
    'site-cyberscoop': { name: 'CyberScoop', url: 'https://cyberscoop.com', dated: 'kept up to date' },
    'site-dive': { name: 'Cybersecurity Dive', url: 'https://www.cybersecuritydive.com', dated: 'kept up to date' },
    'site-record': { name: 'The Record', url: 'https://therecord.media', dated: 'kept up to date' },
    'site-krebs': { name: 'Krebs on Security', url: 'https://krebsonsecurity.com', dated: 'kept up to date' },
    lyra: { name: 'Lyra research', url: '/themes/cybersecurity/idea', dated: RESEARCH_AS_OF },  },
  parts: {
    'what-it-is': {
      tile: 'Keeping computers safe',
      credit: 'CISA and NIST, US agencies',
      blocks: [
        {
          kind: 'picture', picture: 'shield', keys: [{ name: 'Attack', tone: 'bad' }, { name: 'Shield', tone: 1 }, { name: 'Your data', tone: 3 }],
          sentence: 'Keeping computers and their information safe, and getting them back after a break-in.', from: ['cisa-what', 'nist-what'],
        },
        { kind: 'ways' },
      ],
    },
    'what-they-sell': {
      tile: 'Mostly software',
      credit: 'Gartner, reprinted',
      notes: ['A forecast for 2026, rounded.', 'Omdia puts services at about two thirds.'],
      blocks: [
        {
          kind: 'card', label: 'Where the money goes', figure: 'Mostly software', note: '$51 of every $100 spent', from: ['gartner-2025', 'omdia'],
          chart: { kind: 'split', parts: [
            { name: 'Software', share: 51, icon: 'laptop', slot: 1 },
            { name: 'Services', share: 39, icon: 'people', slot: 3 },
            { name: 'Equipment', share: 11, icon: 'link', slot: 4 },
          ] },
        },
        {
          kind: 'rows', title: 'What each kind does', group: 'research', rows: [
            { title: 'Sign-in', second: 'Only the right people get in', icon: 'lock', from: ['okta-sign-in'] },
            { title: 'Network', second: 'Keeps harmful traffic out', icon: 'link', from: ['fortinet-firewall'] },
            { title: 'Laptops and servers', second: 'Stops harmful software', icon: 'laptop', from: ['crowdstrike-devices'] },
            { title: 'Cloud', second: 'Finds what was left open', icon: 'cloud', from: ['wiz-cloud'] },
            { title: 'Email', second: 'Catches fake messages', icon: 'mail', from: ['proofpoint-email'] },
            { title: 'Watching', second: 'Raises the alarm', icon: 'eye', from: ['microsoft-watching'] },
            { title: 'Backup', second: 'Gets clean data back', icon: 'backup', from: ['veeam-backup'] },
            { title: 'Advice', second: 'For firms with no team', icon: 'people', from: ['crowdstrike-services'] },
          ],
        },
      ],
    },
    'market-now': {
      tile: 'US$240B to 310B',
      credit: 'Gartner, IDC, ASD, FBI',
      tileCredit: 'Gartner, IDC',
      blocks: [
        {
          kind: 'card', label: 'Spent on protection, 2026', figure: 'US$240B to 310B', note: ['Two firms.', 'IDC counts more.'], from: ['gartner-2025', 'idc-2026'],
          chart: { kind: 'bars', rows: [
            { name: 'Gartner, 2025', value: 213, text: 'US$213B', slot: 'quiet' },
            { name: 'Gartner, 2026', value: 239.8, text: 'US$240B', slot: 1 },
            { name: 'IDC, 2026', value: 310.4, text: 'US$310B', slot: 7 },
          ] },
        },
        {
          kind: 'card', title: 'Who buys, by IDC', foot: 'Asia-Pacific here leaves out Japan and China.', from: ['idc-guide'],
          chart: { kind: 'bars', rows: [
            { name: 'United States', value: 150, text: 'US$150B', slot: 7 },
            { name: 'Western Europe', value: 69, text: 'US$69B', slot: 7 },
            { name: 'Asia-Pacific', value: 26, text: 'US$26B', slot: 7 },
          ] },
        },
        { kind: 'notice', tone: 'info', title: 'Australia: A$7.6B, up 9.5%', from: ['gartner-australia'] },
        {
          kind: 'card', title: 'What crime costs, a different number', line: 'A report every 6 minutes in Australia',
          foot: ['US$20.9B lost in the US in 2025.', 'Mostly fraud.', 'Reported cases only.'], chart: { kind: 'beats', count: 10, words: 'About ten reports in an hour' }, from: ['asd-2026', 'fbi-2025'],
        },
      ],
    },
    'where-it-could-go': {
      tile: 'Up to US$513B in 2030',
      credit: 'IDC, Gartner second-hand',
      notes: ["Quantum computers could break today's codes.", "Gartner marked itself."],
      blocks: [
        {
          kind: 'card', label: 'Spent on protection in 2030', figure: 'US$373B to 513B', note: 'IDC counts more', from: ['gartner-2030', 'idc-2030', 'idc-guide', 'idc-2026'],
          chart: {
            kind: 'forecast', years: [2024, 2046], drawnTo: 2030, top: 600, unit: 'B', lines: [
              { name: 'Gartner', slot: 1, points: [[2025, 217.7], [2026, 247.5], [2030, 373]] },
              { name: 'IDC', slot: 7, points: [[2026, 310.4], [2029, 430], [2030, 513]] },
            ],
          },
        },
        {
          kind: 'spans', from: ['gartner-2030', 'idc-2030'], spans: [
            { label: '5 years', value: '373 to 513B', note: '2 firms', found: true },
            { label: '10 years', value: 'No line', note: 'None credible', found: false },
            { label: '20 years', value: 'No line', note: 'Not found', found: false },
          ],
        },
        {
          kind: 'rows', title: 'Dates already set', rows: [
            { title: 'Key US systems change codes', second: 'An order', when: { top: 'End', bottom: '2030', sure: true }, from: ['us-order'] },
            { title: 'Australian firms too', second: 'Advice, not law', when: { top: 'End', bottom: '2030', sure: true }, from: ['asd-codes'] },
            { title: 'Old codes not allowed', second: 'US standard', when: { top: 'After', bottom: '2035', sure: true }, from: ['nist-codes'] },
          ],
        },
        {
          kind: 'rows', title: 'A past guess', group: 'learn', rows: [
            { title: 'US$212B in 2025', second: ['Gartner, 2024.', 'Now says 218B'], icon: 'page', tag: { label: 'Close', kind: 'good' }, from: ['gartner-2024', 'gartner-2030'] },
          ],
        },
      ],
    },
    'where-the-money-is': {
      tile: '7 of 14 lost money',
      credit: 'Company reports',
      notes: [
        'Full accounts, latest year.', 'Each dot is a company, best one named.', 'Whole companies: Cisco is 13% security.',
        'NCC Group is its cyber business only.', 'It sells services, so it is not one of the 14.',
      ],
      blocks: [
        {
          kind: 'card', label: 'Kept from each $100', figure: '\u2212$6', note: ['CrowdStrike, full accounts.', 'Its own $22 leaves out staff paid in shares.'], from: ['crowdstrike-accounts'],
          chart: { kind: 'pair', full: { value: -6, name: 'Full accounts' }, own: { value: 22, name: 'Its own “adjusted”' } },
        },
        {
          kind: 'spread', title: '7 of 14 product makers lost money', reach: 40, rows: [
            { name: 'Network', icon: 'link', dots: [
              { company: 'Fortinet', kept: 31, from: ['fortinet-accounts'] }, { company: 'Check Point', kept: 30, from: ['checkpoint-accounts'] },
              { company: 'Cisco', kept: 24, from: ['cisco-accounts'] }, { company: 'Palo Alto', kept: 6, from: ['paloalto-accounts'] },
            ] },
            { name: 'Finding weak spots', icon: 'eye', dots: [
              { company: 'Qualys', kept: 33, from: ['qualys-accounts'] }, { company: 'Rapid7', kept: 1, from: ['rapid7-accounts'] }, { company: 'Tenable', kept: -1, from: ['tenable-accounts'] },
            ] },
            { name: 'Sign-in', icon: 'lock', dots: [{ company: 'Okta', kept: 5, from: ['okta-accounts'] }] },
            { name: 'Laptops, servers', icon: 'laptop', dots: [{ company: 'CrowdStrike', kept: -6, from: ['crowdstrike-accounts'] }, { company: 'SentinelOne', kept: -32, from: ['sentinelone-accounts'] }] },
            { name: 'Cloud and web', icon: 'cloud', dots: [{ company: 'Zscaler', kept: -4, from: ['zscaler-accounts'] }, { company: 'Cloudflare', kept: -10, from: ['cloudflare-accounts'] }] },
            { name: 'Data and backup', icon: 'backup', dots: [{ company: 'Varonis', kept: -23, from: ['varonis-accounts'] }, { company: 'Rubrik', kept: -26, from: ['rubrik-accounts'] }] },
            { name: 'Services', icon: 'people', dots: [{ company: 'NCC Group', kept: -5, from: ['ncc-accounts'] }] },
          ],
        },
      ],
    },
    companies: {
      credit: 'Company reports',
      blocks: [
        {
          kind: 'companies', title: 'Share of sales from security', more: true, companies: [
            { symbol: 'PANW', name: 'Palo Alto', what: 'Firewalls, cloud, sign-in', share: null, from: ['paloalto-accounts'] },
            { symbol: 'CRWD', name: 'CrowdStrike', what: 'Laptops and servers', share: null, from: ['crowdstrike-accounts'] },
            { symbol: 'CSCO', name: 'Cisco', what: 'Network equipment', share: 13, from: ['cisco-accounts'] },
          ],
        },
        { kind: 'notice', tone: 'info', title: 'Two on the ASX', second: "Senetas and archTIS. Both small, and not on Lyra's list yet.", from: ['techpartner'] },
      ],
      all: { label: 'All {n} companies', blocks: [{ kind: 'app-list' }] },
    },
    'who-runs-them': {
      tile: '12 people named',
      credit: 'Company sites and notices',
      notes: ['Initials only.', 'No photos are shown.'],
      blocks: [{ kind: 'people', people: [PEOPLE[0], PEOPLE[1], PEOPLE[2], PEOPLE[3], PEOPLE[4], PEOPLE[5]], more: true }],
      all: { label: 'All 12 companies', blocks: [{ kind: 'people', people: PEOPLE }] },
    },
    funds: {
      tile: '2 on the ASX',
      credit: 'Fund pages',
      notes: ['Cost: a year, for each $1,000.'],
      blocks: [
        { kind: 'notice', tone: 'caution', title: 'Two different funds are called HACK', second: 'Check the exchange.', from: ['hack-asx', 'hack-us'] },
        { kind: 'funds', funds: [FUNDS[0], FUNDS[1], FUNDS[2], FUNDS[3]] },
        {
          kind: 'card', title: 'Biggest in HACK on the ASX', more: true, from: ['hack-asx'],
          chart: { kind: 'bars', rows: [
            { name: 'Cisco', value: 9.1, text: '9.1%', slot: 1 }, { name: 'Broadcom', value: 8.4, text: '8.4%', slot: 2 }, { name: 'Palo Alto', value: 8.4, text: '8.4%', slot: 3 },
            { name: 'Cloudflare', value: 8.1, text: '8.1%', slot: 4 }, { name: 'CrowdStrike', value: 7.5, text: '7.5%', slot: 5 },
          ] },
        },
        { kind: 'notice', tone: 'info', title: 'Cisco is mostly networks, Broadcom mostly chips', from: ['hack-asx', 'cibr'] },
      ],
      all: {
        label: 'All 6 funds', blocks: [{ kind: 'funds', funds: FUNDS }],
        note: ['Cost: a year, for each $1,000.', 'Three more trade, BUG, WCBR and PSWD, but their pages could not be read.'],
      },
    },
    'money-going-in': {
      tile: 'Biggest is not finished',
      credit: 'Company releases, Pinpoint, government pages',
      tileCredit: 'Company releases',
      blocks: [{
        kind: 'tabs', label: 'Kind of money', tabs: [
          { name: 'Deals', blocks: [
            {
              kind: 'card', label: 'The biggest is not finished', figure: 'US$43.9B', note: 'CrowdStrike for Zscaler, paid in shares',
              foot: ['Agreed deals still need approval.', 'Joined a stock market in 2026: none found.'],
              from: ['zscaler-deal', 'varonis-deal', 'wiz-deal', 'wiz-done', 'cyberark-deal', 'cyberark-done', 'armis-deal'],
              chart: { kind: 'bubbles', groups: [
                { name: 'Agreed, not finished', finished: false, items: [
                  { value: 43.9, text: '$43.9B', name: 'Zscaler, by CrowdStrike' }, { value: 6.3, text: '$6.3B', name: 'Varonis, by Proofpoint' },
                ] },
                { name: 'Finished in 2026', finished: true, items: [
                  { value: 32, text: '$32B', name: 'Wiz, by Google' }, { value: 25, text: '$25B', name: 'CyberArk, by Palo Alto' }, { value: 7.75, text: '$7.75B', name: 'Armis, by ServiceNow' },
                ] },
              ] },
            },
            { kind: 'rows', more: true, rows: [{ title: 'Several smaller tools are being bought', second: 'Buyers want to sell the whole set', icon: 'box', from: ['zscaler-deal', 'cyberark-done', 'varonis-deal'] }] },
          ] },
          { name: 'Private', blocks: [
            {
              kind: 'card', label: 'What backers say Cyera is worth', figure: 'US$20B', note: 'It raised US$1B on 16 December', from: ['cyera-dec', 'cyera-jun', 'cyera-2025'],
              chart: { kind: 'columns', rows: [
                { name: 'Jun 2025', value: 6, text: '$6B', slot: 'quiet' }, { name: 'Jun 2026', value: 12, text: '$12B', slot: 'quiet' }, { name: 'Dec 2026', value: 20, text: '$20B', slot: 7 },
              ] },
            },
            {
              kind: 'rows', title: 'Other big rounds', group: 'research', rows: [
                { title: 'Saviynt', second: 'Sign-in, Dec 2025', icon: 'lock', value: 'US$700M', from: ['saviynt'] },
                { title: 'ReliaQuest', second: 'March 2025', icon: 'eye', value: 'US$500M+', from: ['reliaquest'] },
                { title: 'Island', second: 'Work browser, Sep 2026', icon: 'laptop', value: 'US$400M', from: ['island'] },
              ],
            },
            {
              kind: 'rows', title: 'Counted by Pinpoint Search Group, a recruiting firm', foot: ['Only rounds with a public size.', 'No official total exists.'], rows: [
                { title: '2025', value: 'US$13.97B', from: ['pinpoint-2025'] },
                { title: '2026, to September', value: 'US$12.7B', from: ['pinpoint-2026'] },
              ],
            },
          ] },
          { name: 'Governments', blocks: [
            {
              kind: 'rows', label: 'Government money', figure: '2 up, 2 down', rows: [
                { title: 'Australia', second: 'More, over four years', way: 'up', value: 'A$89.3M', valueNote: 'on top of A$586M', from: ['australia-money'] },
                { title: 'United Kingdom', second: 'Extra in Budget 2026', way: 'up', value: '£194M', from: ['uk-money'] },
                { title: 'United States', second: 'A request, not a law', way: 'down', value: 'US$2.49B', valueNote: 'was US$2.87B', from: ['us-money'] },
                { title: 'European Union', second: '2025 to 2027', way: 'down', value: '€355M', valueNote: 'was €390M', from: ['eu-money'] },
              ],
            },
            { kind: 'notice', tone: 'info', title: 'These are not one total', second: 'They cover different years and different things.', from: ['australia-money', 'uk-money', 'us-money', 'eu-money'] },
          ] },
        ],
      }],
      all: { label: 'All seven deals', credit: 'Company releases', blocks: [{ kind: 'rows', rows: DEALS }], note: ['Prices are from when each deal was agreed.', 'A deal that is not finished still needs approval.'] },
    },
    'what-could-go-wrong': {
      tile: '8.5M machines hit at once',
      credit: 'Microsoft, FBI, Lyra research',
      tileCredit: 'Microsoft',
      blocks: [
        { kind: 'sentence', text: 'Wrong if AI does the work cheaply and budgets stop growing', from: ['lyra'] },
        {
          kind: 'card', label: 'One faulty update, July 2024', figure: '8.5M machines', note: ["CrowdStrike's own.", "An estimate."], from: ['microsoft-outage'],
          chart: { kind: 'squares', count: 85, across: 17, each: 'One square is 100,000 machines.' },
        },
        {
          kind: 'rows', title: "What's next", rows: [
            { title: 'Varonis deal', second: 'Expected by then', when: { top: 'Jun', bottom: '2027', sure: false }, from: ['varonis-deal'] },
            // Worked out: "the second half of CrowdStrike's 2028 financial year", which ends in January 2028.
            { title: 'Zscaler deal', second: 'Expected by then', when: { top: 'Jan', bottom: '2028', sure: false }, from: ['zscaler-deal'] },
          ],
        },
        {
          kind: 'rows', title: 'It has happened before', group: 'practice', more: true, rows: [
            { title: 'The guard gets broken into', second: 'F5 and SonicWall, 2025', icon: 'broken-lock', from: ['f5', 'sonicwall'] },
            { title: 'Attackers use AI too', second: 'US$893M lost, FBI, 2025', icon: 'spark', from: ['fbi-2025'] },
            { title: 'Growth stops', second: "Rapid7's sales fell 1.5%", icon: 'down', from: ['rapid7-fall'] },
          ],
        },
      ],
      all: {
        label: 'Sites to follow', credit: 'The sites themselves', note: ['Outside sources, free to read.', 'Places to read, not reasons to buy or sell.'], blocks: [{ kind: 'rows', rows: [
          { title: 'CISA, flaws under attack', second: 'Flaws criminals are using now', url: 'https://www.cisa.gov/known-exploited-vulnerabilities-catalog', from: ['site-flaws'] },
          { title: 'Australian Signals Directorate', second: 'Australian warnings and a yearly report', url: 'https://www.cyber.gov.au', from: ['site-asd'] },
          { title: 'FBI, internet crime', second: 'Alerts, and the yearly count of losses', url: 'https://www.ic3.gov', from: ['site-fbi'] },
          { title: 'US list of known flaws', second: 'Every published flaw', url: 'https://nvd.nist.gov/vuln/data-feeds', from: ['site-nvd'] },
          { title: 'Australian privacy regulator', second: 'Breach counts and penalties', url: 'https://www.oaic.gov.au', from: ['site-oaic'] },
          { title: 'CyberScoop', second: 'Policy and industry news', url: 'https://cyberscoop.com', from: ['site-cyberscoop'] },
          { title: 'Cybersecurity Dive', second: 'Business news', url: 'https://www.cybersecuritydive.com', from: ['site-dive'] },
          { title: 'The Record', second: 'Attacks and policy', url: 'https://therecord.media', from: ['site-record'] },
          { title: 'Krebs on Security', second: 'Careful investigations', url: 'https://krebsonsecurity.com', from: ['site-krebs'] },
        ] }],
      },
    },
  },
});
