import { themeFacts, type FactFund, type FactPerson, type FactRow } from './types';

/**
 * Computer chips' facts, as gathered and read on 25 December 2026. Copied from SEMICONDUCTORS-FACTS.md beside the
 * drawing; a figure with no source there is not here.
 *
 * Kept apart on purpose: sales of chips, and sales of the machines that make them; money spent, money planned for one
 * year, and long plans; and firms that report in won, which are in no chart of dollars. Memory's profit swings, so
 * today's is never drawn without the year it lost money.
 */
const NO_DATE = 'no date on the page';

const PEOPLE = [
  // Resigned on 12 November 2026 and was brought back on 23 November.
  { name: 'Jensen Huang', company: 'Nvidia', role: 'Founder, left 12 Nov, back 23 Nov', symbol: 'NVDA', from: ['nvidia-huang', 'nvidia-back'] },
  { name: 'Lisa Su', company: 'AMD', role: 'Chief since October 2014', symbol: 'AMD', from: ['amd-board'] },
  { name: 'C.C. Wei', company: 'TSMC', role: 'Chairman since June 2024', symbol: 'TSM', from: ['wei-wikipedia'] },
  { name: 'Hock Tan', company: 'Broadcom', role: 'Chief since 2006', symbol: 'AVGO', from: ['broadcom-tan'] },
  { name: 'Lip-Bu Tan', company: 'Intel', role: 'Chief since March 2025', symbol: 'INTC', from: ['intel-tan'] },
  { name: 'Sanjay Mehrotra', company: 'Micron', role: 'Chief, joined in 2017', symbol: 'MU', from: ['micron-people'] },
  { name: 'Cristiano Amon', company: 'Qualcomm', role: 'Chief since June 2021', symbol: 'QCOM', from: ['qualcomm-amon'] },
  { name: 'Rene Haas', company: 'Arm', role: 'Chief since February 2022', symbol: 'ARM', from: ['arm-people'] },
  { name: 'Christophe Fouquet', company: 'ASML', role: 'Chief since April 2024', symbol: 'ASML', from: ['asml-fouquet'] },
  { name: 'Kwak Noh-jung', company: 'SK hynix', role: 'Chief since March 2022', from: ['hynix-kwak'] },
  { name: 'Young Hyun Jun', company: 'Samsung, chip division', role: 'Vice chairman', from: ['samsung-jun'] },
  { name: 'Haviv Ilan', company: 'Texas Instruments', role: 'Chief since 2023', symbol: 'TXN', from: ['ti-ilan'] },
] as const satisfies readonly FactPerson<string>[];

const FUNDS = [
  {
    code: 'SEMI', exchange: 'ASX', name: 'Global X Semiconductor', costPct: 0.45, companies: 30, topFivePct: 52, holdingsOn: '24 Dec', from: ['semi'],
    largest: [{ name: 'Broadcom', pct: 14.5 }, { name: 'TSMC', pct: 10.5 }, { name: 'Micron', pct: 9.7 }, { name: 'AMD', pct: 8.9 }, { name: 'Nvidia', pct: 8.1 }],
  },
  {
    code: 'SMHG', exchange: 'ASX', name: 'VanEck Global Semiconductor', costPct: 0.35, companies: 35, topFivePct: 37, holdingsOn: 'Nov', from: ['smhg', 'smhg-sheet'],
    largest: [{ name: 'Broadcom', pct: 8.6 }, { name: 'Nvidia', pct: 8.2 }, { name: 'TSMC', pct: 7.5 }, { name: 'Micron', pct: 6.6 }, { name: 'AMD', pct: 6.5 }],
  },
  {
    code: 'SMH', exchange: 'US', name: 'VanEck Semiconductor', costPct: 0.35, companies: 26, topFivePct: 46, holdingsOn: '30 Nov', from: ['smh'],
    largest: [{ name: 'Nvidia', pct: 17.5 }, { name: 'TSMC', pct: 10 }, { name: 'Broadcom', pct: 6.5 }, { name: 'Texas Instruments', pct: 6.3 }, { name: 'AMD', pct: 5.3 }],
  },
  {
    code: 'DRAM', exchange: 'US', name: 'Roundhill Memory', costPct: 0.65, companies: 24, topFivePct: 87, holdingsOn: '23 Dec', from: ['dram'],
    largest: [{ name: 'Samsung', pct: 26.5 }, { name: 'SK hynix', pct: 24.7 }, { name: 'Micron', pct: 23.5 }, { name: 'CXMT', pct: 7.3 }, { name: 'Seagate', pct: 4.7 }],
  },
  {
    code: 'SOXX', exchange: 'US', name: 'iShares Semiconductor', costPct: 0.33, companies: 30, topFivePct: 42, holdingsOn: '23 Dec', from: ['soxx-sheet', 'soxx'],
    largest: [{ name: 'Broadcom', pct: 9.5 }, { name: 'AMD', pct: 8.8 }, { name: 'Micron', pct: 8.6 }, { name: 'Intel', pct: 7.6 }, { name: 'Nvidia', pct: 7.1 }],
  },
  {
    code: 'SOXQ', exchange: 'US', name: 'Invesco PHLX Semiconductor', costPct: 0.19, companies: 31, topFivePct: 40, holdingsOn: '23 Dec', from: ['soxq'],
    largest: [{ name: 'Broadcom', pct: 11.9 }, { name: 'Nvidia', pct: 10.7 }, { name: 'Micron', pct: 8.6 }, { name: 'AMD', pct: 4.4 }, { name: 'Marvell', pct: 4.4 }],
  },
  {
    code: 'XSD', exchange: 'US', name: 'State Street S&P Semiconductor', costPct: 0.35, companies: 44, topFivePct: 15, holdingsOn: '23 Dec', from: ['xsd'],
    largest: [{ name: 'Lattice', pct: 3.3 }, { name: 'Broadcom', pct: 3.2 }, { name: 'Cerebras', pct: 3.1 }, { name: 'Rambus', pct: 3 }, { name: 'SiTime', pct: 2.9 }],
  },
  {
    code: 'PSI', exchange: 'US', name: 'Invesco Semiconductors', costPct: 0.55, companies: 31, topFivePct: 27, holdingsOn: '23 Dec', from: ['psi'],
    largest: [{ name: 'Broadcom', pct: 6.3 }, { name: 'Micron', pct: 5.4 }, { name: 'AMD', pct: 5.3 }, { name: 'Texas Instruments', pct: 5 }, { name: 'KLA', pct: 4.8 }],
  },
  {
    code: 'FTXL', exchange: 'US', name: 'First Trust Nasdaq Semiconductor', costPct: 0.6, companies: 37, topFivePct: 37, holdingsOn: '23 Dec', from: ['ftxl'],
    largest: [{ name: 'Broadcom', pct: 9.8 }, { name: 'Qualcomm', pct: 8.7 }, { name: 'Micron', pct: 7.3 }, { name: 'Intel', pct: 5.9 }, { name: 'Nvidia', pct: 5.8 }],
  },
  {
    code: 'SHOC', exchange: 'US', name: 'Strive U.S. Semiconductor', costPct: 0.4, companies: null, topFivePct: 54, holdingsOn: '24 Dec', from: ['shoc'],
    largest: [{ name: 'Nvidia', pct: 21.2 }, { name: 'Broadcom', pct: 12.3 }, { name: 'AMD', pct: 10.4 }, { name: 'Micron', pct: 5 }, { name: 'Intel', pct: 4.8 }],
  },
  {
    code: 'SMHX', exchange: 'US', name: 'VanEck Fabless Semiconductor', costPct: 0.35, companies: 23, topFivePct: 50, holdingsOn: '30 Nov', from: ['smhx'],
    largest: [{ name: 'Nvidia', pct: 16.7 }, { name: 'Broadcom', pct: 14.2 }, { name: 'AMD', pct: 7 }, { name: 'Monolithic Power', pct: 6 }, { name: 'Synopsys', pct: 6 }],
  },
  {
    code: 'CHPS', exchange: 'US', name: 'Xtrackers Semiconductor Select', costPct: 0.15, companies: 53, topFivePct: 25, holdingsOn: '30 Sep', from: ['chps'],
    largest: [{ name: 'AMD', pct: 5.3 }, { name: 'Micron', pct: 5 }, { name: 'Nvidia', pct: 5 }, { name: 'Intel', pct: 4.9 }, { name: 'ASML', pct: 4.7 }],
  },
] as const satisfies readonly FactFund<string>[];

const PLANNED = [
  { title: 'TSMC', second: '2026', icon: 'calendar', value: 'US$60 to 64B', from: ['tsmc-plan'] },
  { title: 'Micron', second: 'First half of its 2027', icon: 'calendar', value: 'About US$25B', from: ['micron-plan'] },
] as const satisfies readonly FactRow<string>[];

const LONG_PLANS = [
  { title: 'Micron', second: 'In the US, to 2035', icon: 'clock', value: 'Over US$250B', from: ['micron-us'] },
  { title: 'TSMC', second: 'In the US', icon: 'clock', value: 'US$265B', from: ['tsmc-us'] },
] as const satisfies readonly FactRow<string>[];

export const semiconductors = themeFacts({
  slug: 'semiconductors',
  icon: 'chip',
  checked: '2026-12-25',
  sources: {
    'nist-what': { name: 'NIST, the US standards body', url: 'https://www.nist.gov/semiconductors', dated: '5 Oct 2026' },
    'nist-switch': { name: 'NIST, on how a chip switches', url: 'https://www.nist.gov/blogs/taking-measure/why-nist-putting-its-chips-us-manufacturing', dated: '7 Oct 2022' },
    'wsts-forecast': { name: 'WSTS, sales and forecast', url: 'https://www.wsts.org/esraCMS/extension/media/f/WST/7884/WSTS-Autumn-FC-Release-2026-12-01-draft.pdf', dated: '1 Dec 2026' },
    'wsts-history': { name: 'WSTS, record of past sales', url: 'https://www.wsts.org/esraCMS/extension/media/f/WST/7923/WSTS-Historical-Billings-Report-Oct_2026.xlsx', dated: 'to October 2026' },
    'wsts-2024': { name: 'WSTS, its 2024 forecast', url: 'https://www.wsts.org/esraCMS/extension/media/f/WST/6765/WSTS_FC-Release-2024_11.pdf', dated: 'December 2024' },
    'us-taiwan': { name: 'US trade office, on Taiwan', url: 'https://www.trade.gov/country-commercial-guides/taiwan-semiconductors-including-chip-design-ai', dated: '1 Dec 2025' },
    pwc: { name: 'PwC, on 2030', url: 'https://www.pwc.com/gx/en/1/industries/technology-media-telecom/semiconductor-outlook.html', dated: '3 Dec 2026' },
    'mckinsey-new': { name: 'Bits&Chips, on McKinsey', url: 'https://bits-chips.com/article/mckinsey-raises-2030-chip-market-forecast-to-2-3t/', dated: '29 Sep 2026', how: 'news report' },
    'mckinsey-january': { name: 'Bits&Chips, on McKinsey in January', url: 'https://bits-chips.com/article/rethinking-the-chip-market-pushes-2030-estimate-to-1-6t/', dated: '26 Jan 2026', how: 'news report' },
    'mckinsey-2022': { name: 'McKinsey, its 2022 guess', url: 'https://www.emsnow.com/the-semiconductor-decade-a-trillion-dollar-industry-says-mckinsey/', dated: 'April 2022', how: 'reprinted' },
    'tsmc-2030': { name: 'The Market Reporter, on TSMC', url: 'https://www.themarketreporter.co.uk/companies/news/1092274/tsmc-raises-global-chip-market-forecast-to-1-5-trillion-as-ai-demand-surges-1092274.html', dated: '14 May 2026', how: 'news report' },
    'asml-2030': { name: 'ASML, on 2030', url: 'https://ourbrand.asml.com/m/8ab959d4926657b/original/asml-2025-annual-report-strategic-report-section.pdf', dated: '2025 annual report' },
    'deloitte-2036': { name: 'Deloitte, on 2036', url: 'https://www.deloitte.com/us/en/insights/industry/technology/technology-media-telecom-outlooks/semiconductor-industry-outlook.html', dated: '5 Feb 2026' },

    'hynix-2025': { name: 'SK hynix, 2025 accounts', url: 'https://news.skhynix.com/en?p=866', dated: 'year to December 2025' },
    'hynix-2023': { name: 'SK hynix, 2023 accounts', url: 'https://news.skhynix.com/en/?p=2190', dated: 'year to December 2023' },
    'micron-accounts': { name: 'Micron, yearly accounts', url: 'https://www.manilatimes.net/2026/10/01/tmt-newswire/globenewswire/micron-technology-inc-reports-record-fiscal-fourth-quarter-and-full-year-2026-results/2436577', dated: 'year to 3 Sep 2026', how: 'reprinted' },
    'samsung-accounts': { name: 'Samsung, 2025 accounts', url: 'https://images.samsung.com/is/content/samsung/assets/global/ir/docs/2025_4Q_Interim_Report.pdf', dated: 'year to December 2025' },
    'nvidia-accounts': { name: 'Nvidia, yearly accounts', url: 'https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-fourth-quarter-and-fiscal-2026', dated: 'year to 25 Jan 2026' },
    'broadcom-accounts': { name: 'Broadcom, yearly accounts', url: 'https://www.prnewswire.com/news-releases/broadcom-inc-announces-fourth-quarter-and-fiscal-year-2026-financial-results-and-quarterly-dividend-302962491.html', dated: 'year to 1 Nov 2026' },
    'arm-accounts': { name: 'Arm, UK accounts', url: 'https://find-and-update.company-information.service.gov.uk/company/11299879/filing-history/MzU0NDU0NzMxOGFkaXF6a2N4/document?format=pdf&download=0', dated: 'year to 31 Mar 2026' },
    'amd-accounts': { name: 'AMD, 2025 accounts', url: 'https://ir.amd.com/news-events/press-releases/detail/1276/amd-reports-fourth-quarter-and-full-year-2025-financial-results', dated: 'year to December 2025' },
    'cadence-accounts': { name: 'Cadence, 2025 accounts', url: 'https://www.design-reuse.com/news/202530117-cadence-reports-fourth-quarter-and-fiscal-year-2025-financial-results', dated: 'year to December 2025', how: 'reprinted' },
    'synopsys-accounts': { name: 'Synopsys, yearly accounts', url: 'https://www.prnewswire.com/news-releases/synopsys-posts-financial-results-for-fourth-quarter-and-fiscal-year-2026-302960900.html', dated: 'year to 31 Oct 2026' },
    'tsmc-accounts': { name: 'TSMC, 2025 accounts', url: 'https://investor.tsmc.com/english/encrypt/files/encrypt_file/reports/2026-01/00fe50f72b38d74e6b9b066398f020f337cd4e9d/4Q25%20Management%20Report.pdf', dated: 'year to December 2025' },
    'smic-accounts': { name: 'SMIC, 2025 accounts', url: 'https://www.hkexnews.hk/listedco/listconews/sehk/2026/0326/2026032601294.pdf', dated: 'year to December 2025' },
    'gf-accounts': { name: 'Power Semiconductors Weekly, on GlobalFoundries', url: 'https://www.powersemiconductorsweekly.com/2026/02/11/globalfoundries-reports-strong-q4-and-full-year-2025-results-authorizes-500-million-share-buyback/', dated: '11 Feb 2026', how: 'news report' },
    'intel-accounts': { name: 'Intel, 2025 accounts', url: 'https://www.intc.com/news-events/press-releases/detail/1759/intel-reports-fourth-quarter-and-full-year-2025-financial-results', dated: 'year to December 2025' },
    'adi-accounts': { name: 'Analog Devices, yearly accounts', url: 'https://www.prnewswire.com/news-releases/analog-devices-reports-record-fourth-quarter-and-fiscal-2026-financial-results-302948778.html', dated: 'year to 31 Oct 2026' },
    'ti-accounts': { name: 'Texas Instruments, 2025 accounts', url: 'https://www.ti.com/about-ti/newsroom/news-releases/2026/2026-01-27-ti-reports-q4-2025-and-2025-financial-results-and-shareholder-returns.html', dated: 'year to December 2025' },
    'nxp-accounts': { name: 'NXP, 2025 accounts', url: 'https://mfn.se/all/a/nxp-semiconductors/nxp-semiconductors-reports-fourth-quarter-and-full-year-2025-results-5adcbe70', dated: 'year to December 2025', how: 'reprinted' },
    'infineon-accounts': { name: 'Infineon, yearly accounts', url: 'https://news.europawire.eu/infineon-reports-e16-35-billion-fy-2026-revenue-and-forecasts-over-20-percent-growth-for-2027/eu-press-release/2026/11/10/16/27/06/187084/', dated: 'year to 30 Sep 2026', how: 'reprinted' },
    'kla-accounts': { name: 'KLA, yearly accounts', url: 'https://ir.kla.com/news-events/press-releases/detail/518/kla-corporation-reports-fiscal-2026-fourth-quarter-and-full', dated: 'year to 30 Jun 2026' },
    'lam-accounts': { name: 'Lam Research, yearly accounts', url: 'https://www.prnewswire.com/news-releases/lam-research-corporation-reports-financial-results-for-the-quarter-ended-june-28-2026-302838154.html', dated: 'year to 28 Jun 2026' },
    'amat-accounts': { name: 'Applied Materials, yearly accounts', url: 'https://6ix.com/news/applied-materials-announces-fourth-quarter-and-fiscal-year-2026-results', dated: 'year to 25 Oct 2026', how: 'reprinted' },
    'tel-accounts': { name: 'Tokyo Electron, yearly accounts', url: 'https://www.tel.com/ir/library/report/pjuomj00000000tf-att/fy26q4tanshin-e.pdf', dated: 'year to 31 Mar 2026' },
    'asml-accounts': { name: 'ASML, 2025 accounts', url: 'https://ourbrand.asml.com/m/419103cb23dfeaa4/original/asml-2025-annual-report-financial-performance-section.pdf', dated: 'year to December 2025' },
    'advantest-accounts': { name: 'Advantest, yearly accounts', url: 'https://www.advantest.com/news/2026/a81o6o0000000hgw-att/E_FR_FY2025_FN.pdf', dated: 'year to 31 Mar 2026' },
    'teradyne-accounts': { name: 'Teradyne, 2025 accounts', url: 'https://investors.teradyne.com/news-events/press-releases/detail/433', dated: 'year to December 2025' },
    'shinetsu-accounts': { name: 'Shin-Etsu, yearly accounts', url: 'https://www.shinetsu.co.jp/wp-content/uploads/2025/07/20260428_con_E.pdf', dated: 'year to 31 Mar 2026' },
    'entegris-accounts': { name: 'Entegris, 2025 accounts', url: 'https://www.financialcontent.com/article/bizwire-2026-2-10-entegris-reports-results-for-fourth-quarter-of-2025', dated: 'year to December 2025', how: 'reprinted' },
    'sumco-accounts': { name: 'SUMCO, 2025 accounts, in Japanese', url: 'https://japanir.jp/wp-content/uploads/2026/02/3436-20260210-02.pdf', dated: 'year to December 2025' },
    'ase-accounts': { name: 'ASE, 2025 accounts, not yet audited', url: 'https://www.prnewswire.com/news-releases/ase-technology-holding-co-ltd-reports-its-unaudited-consolidated-financial-results-for-the-fourth-quarter-and-the-full-year-of-2025-302679779.html', dated: 'year to December 2025' },
    'amkor-accounts': { name: 'Amkor, 2025 accounts', url: 'https://iconnect007.com/article/148803/amkor-technology-announces-q4-and-fullyear-2025-financial-results/148800/ein', dated: 'year to December 2025', how: 'reprinted' },

    weebit: { name: 'Weebit Nano, yearly meeting', url: 'https://www.weebit-nano.com/wp-content/uploads/2026/11/261123.-Weebit-2026-Annual-General-Meeting-Presentation.pdf', dated: 'November 2026' },
    brainchip: { name: 'BrainChip, annual report', url: 'https://investor.brainchip.com/wp-content/uploads/2026/09/2026-02-26-2025-Annual-Report.pdf', dated: '26 Feb 2026' },
    onto: { name: 'Onto Innovation, what it makes', url: 'https://ontoinnovation.com/', dated: NO_DATE },
    camtek: { name: 'Camtek, what it makes', url: 'https://www.camtek.com/', dated: NO_DATE },
    apple: { name: 'Apple, yearly results', url: 'https://www.apple.com/newsroom/2026/11/apple-reports-fourth-quarter-results/', dated: 'November 2026' },
    'arm-what': { name: 'Arm, what it does', url: 'https://www.arm.com/company', dated: NO_DATE },
    navitas: { name: 'Navitas, what it makes', url: 'https://ir.navitassemi.com/', dated: NO_DATE },
    'amkor-what': { name: 'Amkor, what it does', url: 'https://amkor.com/', dated: NO_DATE },
    formfactor: { name: 'FormFactor, what it makes', url: 'https://www.formfactor.com/company/', dated: NO_DATE },
    mks: { name: 'MKS, quarterly results', url: 'https://www.sec.gov/Archives/edgar/data/0001049502/000119312526447410/mksi-ex99_1.htm', dated: '4 Nov 2026' },
    'gf-what': { name: 'GlobalFoundries, what it does', url: 'https://gf.com/about-gf/', dated: NO_DATE },

    'nvidia-huang': { name: 'Nvidia, on Jensen Huang', url: 'https://nvidianews.nvidia.com/bios/jensen-huang', dated: NO_DATE },
    'nvidia-back': { name: 'Nvidia, its notice', url: 'https://nvidianews.nvidia.com/news/nvidia-board-reinstates-jensen-huang-as-president-ceo-and-board-director', dated: '23 Nov 2026' },
    'amd-board': { name: 'AMD, its board', url: 'https://ir.amd.com/governance/board-of-directors', dated: NO_DATE },
    'wei-wikipedia': { name: 'Wikipedia, on C.C. Wei', url: 'https://en.wikipedia.org/wiki/Che-Chia_Wei', dated: 'read 25 Dec 2026', how: 'second-hand' },
    'broadcom-tan': { name: 'Broadcom, on Hock Tan', url: 'https://www.broadcom.com/downloadable-assets/Hock-Tan.pdf', dated: NO_DATE },
    'intel-tan': { name: 'Intel, on Lip-Bu Tan', url: 'https://newsroom.intel.com/biography/lip-bu-tan', dated: NO_DATE },
    'micron-people': { name: 'Micron, its leaders', url: 'https://www.micron.com/about/company/leadership', dated: NO_DATE },
    'qualcomm-amon': { name: 'Qualcomm, on Cristiano Amon', url: 'https://www.prnewswire.com/news-releases/qualcomm-announces-cristiano-amon-appointed-chief-executive-officer-elect-301200671.html', dated: 'from 30 Jun 2021' },
    'arm-people': { name: 'Arm, its leaders', url: 'https://www.arm.com/company/leadership', dated: NO_DATE },
    'asml-fouquet': { name: 'ASML, its notice', url: 'https://live.euronext.com/sites/default/files/company_press_releases/attachments/2023/11/30/cpr01_hugin_2023_11_30%20Press%20release%20ASML%20BoM%20Announcement%20FINAL.pdf', dated: '30 Nov 2023' },
    'hynix-kwak': { name: 'Korea Times, on SK hynix', url: 'https://www.koreatimes.co.kr/business/companies/20261030/sk-group-reshuffles-energy-leadership', dated: '30 Oct 2026', how: 'news report' },
    'samsung-jun': { name: 'Samsung, its new leaders', url: 'https://news.samsungsemiconductor.com/global/samsung-electronics-announces-new-leadership-3/', dated: '20 Nov 2026' },
    'ti-ilan': { name: 'Texas Instruments, on Haviv Ilan', url: 'https://www.prnewswire.com/news-releases/ti-names-president-and-ceo-haviv-ilan-as-chairman-of-the-board-302586734.html', dated: 'chairman from January 2026' },

    semi: { name: 'Global X, on SEMI', url: 'https://www.globalxetfs.com.au/funds/semi/', dated: '24 Dec 2026' },
    smhg: { name: 'VanEck, on SMHG', url: 'https://www.vaneck.com.au/etf/equity/smhg/snapshot/', dated: '23 Dec 2026' },
    'smhg-sheet': { name: 'VanEck, SMHG fact sheet', url: 'https://www.vaneck.com.au/library/vaneck-etfs/smhg-fact-sheet.pdf', dated: 'November 2026' },
    smh: { name: 'VanEck, SMH fact sheet', url: 'https://www.vaneck.com/us/en/investments/semiconductor-etf-smh-fact-sheet.pdf', dated: '30 Nov 2026' },
    'soxx-sheet': { name: 'iShares, SOXX fact sheet', url: 'https://www.ishares.com/us/literature/fact-sheet/soxx-ishares-semiconductor-etf-fund-fact-sheet-en-us.pdf', dated: 'September 2026' },
    soxx: { name: 'iShares, what SOXX holds', url: 'https://www.ishares.com/us/products/239705/ishares-semiconductor-etf/latest-holdings.csv', dated: '23 Dec 2026' },
    dram: { name: 'Roundhill, on DRAM', url: 'https://www.roundhillinvestments.com/etf/dram/', dated: '23 Dec 2026' },
    soxq: { name: 'Invesco, on SOXQ', url: 'https://www.invesco.com/us/en/financial-products/etfs/invesco-phlx-semiconductor-etf.html', dated: '23 Dec 2026' },
    xsd: { name: 'State Street, on XSD', url: 'https://www.ssga.com/us/en/intermediary/etfs/state-street-spdr-sp-semiconductor-etf-xsd', dated: '23 Dec 2026' },
    psi: { name: 'Invesco, on PSI', url: 'https://www.invesco.com/us/en/financial-products/etfs/invesco-semiconductors-etf.html', dated: '23 Dec 2026' },
    ftxl: { name: 'First Trust, on FTXL', url: 'https://www.ftportfolios.com/Retail/Etf/EtfSummary.aspx?Ticker=FTXL', dated: '23 Dec 2026' },
    shoc: { name: 'Strive, on SHOC', url: 'https://www.strivefunds.com/shoc', dated: '24 Dec 2026' },
    smhx: { name: 'VanEck, SMHX fact sheet', url: 'https://www.vaneck.com/us/en/investments/fabless-semiconductor-etf-smhx-fact-sheet.pdf', dated: '30 Nov 2026' },
    chps: { name: 'Xtrackers, CHPS fact sheet', url: 'https://etf.dws.com/en-us/AssetDownload/Index/d2810ec8-862d-4b4c-bdee-dbc97d3b99c3/CHPS-Fact-Sheet.pdf', dated: '30 Sep 2026' },

    'tsmc-plan': { name: 'TSMC, October call', url: 'https://investor.tsmc.com/english/encrypt/files/encrypt_file/reports/2026-10/eba4fac72873bf546b669bd2b5d973df5c93215d/TSMC%203Q26%20Transcript.pdf', dated: 'October 2026' },
    'micron-spent': { name: 'Micron, what it spent', url: 'https://investors.micron.com/news/press-release/2026/Micron-Technology-Inc--Reports-Record-Fiscal-Fourth-Quarter-and-Full-Year-2026-Results/', dated: '30 Sep 2026' },
    'micron-plan': { name: 'Micron, its remarks', url: 'https://investors.micron.com/files/doc_financials/2026/q4/Q4-FY26-Prepared-Remarks.pdf', dated: '30 Sep 2026' },
    'micron-us': { name: 'Micron, US plans', url: 'https://investors.micron.com/news/press-release/2026/Micron-Accelerates-U-S--Investments-Pours-First-Concrete-at-New-York-Fab/default.aspx', dated: '9 Jul 2026' },
    'tsmc-us': { name: 'US government, on TSMC', url: 'https://www.nist.gov/news-events/news/2026/07/trump-administration-secures-additional-100-billion-us-semiconductor', dated: '16 Jul 2026' },
    'samsung-spent': { name: 'Samsung, shareholder papers', url: 'https://images.samsung.com/is/content/samsung/assets/global/ir/docs/2026_SEC_AGMReferenceMaterial_02_vF.pdf', dated: '2025 spending' },
    'samsung-plan': { name: 'Samsung, quarterly results', url: 'https://news.samsung.com/global/samsung-electronics-announces-third-quarter-2026-results', dated: '29 Oct 2026' },
    'hynix-spent': { name: 'Asia Business Daily, on SK hynix', url: 'https://www.asiae.co.kr/en/article/2026111619495885604', dated: '16 Nov 2026', how: 'news report' },
    'hynix-long': { name: 'SK hynix, on its factories', url: 'https://news.skhynix.com/en/fab-facility-investment-2026/', dated: '7 Aug 2026' },
    'ti-long': { name: 'Texas Instruments, US factories', url: 'https://www.ti.com/about-ti/newsroom/news-releases/2025/texas-instruments-plans-to-invest-more-than--60-billion-to-manufacture-billions-of-foundational-semiconductors-in-the-us.html', dated: '18 Jun 2025' },

    lumentum: { name: 'Lumentum, on the Marvell deal', url: 'https://investor.lumentum.com/financial-news-releases/news-details/2026/Marvell-and-Lumentum-to-Combine-Creating-a-Category-Leader-in-AI-Connectivity/default.aspx', dated: '2 Nov 2026' },
    'silicon-labs': { name: 'Texas Instruments, on Silicon Labs', url: 'https://www.prnewswire.com/news-releases/texas-instruments-to-acquire-silicon-labs-302678832.html', dated: '4 Feb 2026' },
    'intel-stake': { name: 'Intel, on the US stake', url: 'https://www.intc.com/news-events/press-releases/detail/1748/intel-and-trump-administration-reach-historic-agreement', dated: '22 Aug 2025' },
    'intel-stake-paid': { name: 'Intel, what it has been paid', url: 'https://www.intc.com/news-events/press-releases/detail/1753/intel-reports-third-quarter-2025-financial-results', dated: 'October 2025' },
    ansys: { name: 'Synopsys, on Ansys', url: 'https://investor.synopsys.com/news/news-details/2025/Synopsys-Completes-Acquisition-of-Ansys/default.aspx', dated: '17 Jul 2025' },
    'ansys-agreed': { name: 'Synopsys, the price', url: 'https://news.synopsys.com/2024-01-16-Synopsys-to-Acquire-Ansys,-Creating-a-Leader-in-Silicon-to-Systems-Design-Solutions', dated: '16 Jan 2024' },
    ampere: { name: 'SoftBank, on Ampere', url: 'https://group.softbank/en/news/press/20251126', dated: '26 Nov 2025' },
    'ampere-agreed': { name: 'SoftBank, the price', url: 'https://group.softbank/en/news/press/20250320', dated: '20 Mar 2025' },
    'nvidia-intel': { name: 'Nvidia, on Intel', url: 'https://investor.nvidia.com/news/press-release-details/2025/NVIDIA-and-Intel-to-Develop-AI-Infrastructure-and-Personal-Computing-Products/default.aspx', dated: '18 Sep 2025' },
    groq: { name: 'Groq, on its licence', url: 'https://groq.com/newsroom/groq-and-nvidia-enter-non-exclusive-inference-technology-licensing-agreement-to-accelerate-ai-inference-at-global-scale', dated: '24 Dec 2025' },
    'groq-paid': { name: 'Nvidia, what it paid Groq', url: 'https://investor.nvidia.com/news/press-release-details/2026/NVIDIA-Announces-Financial-Results-for-Fourth-Quarter-and-Fiscal-2026/default.aspx', dated: 'year to 25 Jan 2026' },
    'hynix-listing': { name: 'The Tech Capital, on SK hynix', url: 'https://thetechcapital.com/sk-hynix-raises-26-5-billion-in-nasdaq-ads-offering/', dated: 'July 2026', how: 'news report' },
    'hynix-second': { name: 'SK hynix, on its US listing', url: 'https://news.skhynix.com/en/skhynix-lists-adrs-on-nasdaq/', dated: 'July 2026' },
    'cxmt-listing': { name: 'China Daily, on CXMT', url: 'https://global.chinadaily.com.cn/a/202607/28/WS6a67eb6ba310986e2b46793a.html', dated: '28 Jul 2026', how: 'news report' },
    'cerebras-listing': { name: 'Cerebras, on its listing', url: 'https://www.cerebras.ai/press-release/cerebras-systems-announces-pricing-of-initial-public-offering', dated: 'May 2026' },

    'us-chips': { name: 'US chips programme', url: 'https://www.nist.gov/chips', dated: NO_DATE },
    'eu-chips': { name: 'EU budget, on chips', url: 'https://commission.europa.eu/strategy-and-policy/eu-budget/motion/focus/eu-budget-bolsters-europes-technological-leadership-european-chips-act_en', dated: NO_DATE },
    'china-fund': { name: 'Chinese government, on its chip fund', url: 'https://english.www.gov.cn/news/202405/29/content_WS66569746c6d0868f4e8e7987.html', dated: '29 May 2024' },
    'korea-fund': { name: 'Korean government, on its fund', url: 'https://www.korea.net/NewsFocus/policies/view?articleId=278800', dated: '11 Sep 2025' },
    'taiwan-plan': { name: 'Taiwanese government, its plan', url: 'https://english.ey.gov.tw/News3/9E5540D592A5FECD/e4e0680d-0ca2-4239-9e14-34716721366f', dated: '2024 to 2033' },
    syenta: { name: 'National Reconstruction Fund, on Syenta', url: 'https://www.nrf.gov.au/news-and-media-releases/national-reconstruction-fund-corporation-invests-101-million-syenta-help-anchor-semiconductor-manufacturing-sector-australia', dated: '12 Nov 2026' },
    sqc: { name: 'National Reconstruction Fund, on Silicon Quantum Computing', url: 'https://www.nrf.gov.au/news-and-media-releases/national-reconstruction-fund-bolsters-australias-quantum-computing-and-atomic-scale-semiconductor-manufacturing-capability-20-million-investment-silicon-quantum-computing', dated: '11 Jun 2026' },

    h20: { name: 'Nvidia, on the blocked sale', url: 'https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-first-quarter-fiscal-2026', dated: '28 May 2025' },
    'tsmc-report': { name: 'TSMC, annual report', url: 'https://investor.tsmc.com/sites/ir/annual-report/2025/2025%20Annual%20Report_E.pdf', dated: '2025' },
    'site-wsts': { name: 'WSTS', url: 'https://www.wsts.org/67/Historical-Billings-Report', dated: 'monthly' },
    'site-sia': { name: 'Semiconductor Industry Association', url: 'https://www.semiconductors.org', dated: NO_DATE },
    'site-chips': { name: 'US chips programme, news', url: 'https://www.nist.gov/chips/chips-news-releases', dated: 'as it happens' },
    'site-korea': { name: "Korea's trade ministry", url: 'https://english.motir.go.kr/eng/article/EATCLdfa319ada', dated: 'monthly' },
    'site-tsmc': { name: 'TSMC, monthly sales', url: 'https://investor.tsmc.com/english/monthly-revenue/2026', dated: 'monthly' },
    'site-taiwan': { name: "Taiwan's economy ministry", url: 'https://www.moea.gov.tw/Mns/dos_e/home/Home.aspx', dated: 'monthly' },
    'site-semieng': { name: 'Semiconductor Engineering', url: 'https://semiengineering.com', dated: 'daily' },
    'site-eetimes': { name: 'EE Times', url: 'https://www.eetimes.com', dated: 'daily' },
    'site-digest': { name: 'Semiconductor Digest', url: 'https://www.semiconductor-digest.com', dated: 'daily' },
    'site-toms': { name: "Tom's Hardware", url: 'https://www.tomshardware.com', dated: 'daily' },
  },
  parts: {
    'what-it-is': {
      tile: 'Tiny switches on silicon',
      credit: 'NIST, the US standards body',
      blocks: [
        {
          kind: 'picture', picture: 'chip', keys: [{ name: 'Silicon disc', tone: 1 }, { name: 'One chip', tone: 2 }, { name: 'One switch', tone: 7 }],
          sentence: 'Tiny switches on silicon that let machines calculate, remember and sense.', from: ['nist-what', 'nist-switch'],
        },
        { kind: 'ways' },
      ],
    },
    'what-they-sell': {
      tile: 'Logic and memory lead',
      credit: 'WSTS, the industry count, rounded',
      blocks: [
        {
          kind: 'card', label: 'Chips sold in 2025', figure: '2 of every US$3', note: 'went on logic and memory', from: ['wsts-forecast'],
          chart: { kind: 'shares', columns: [
            [{ name: 'Logic', share: 38, icon: 'chip', slot: 1 }],
            [{ name: 'Memory', share: 29, icon: 'memory', slot: 2 }],
            [{ name: 'Analog', share: 11, icon: 'wave', slot: 3 }, { name: 'Small processors', share: 11, icon: 'cog', slot: 4 }],
            [{ name: 'Light', share: 5, icon: 'bulb', slot: 5 }, { name: 'Single switches', share: 4, icon: 'switch', slot: 6 }, { name: 'Sensors', share: 3, icon: 'eye', slot: 7 }],
          ] },
        },
        {
          kind: 'rows', rows: [
            { title: 'Logic', second: 'Does the calculating, AI too', icon: 'chip', slot: 1, value: '38%', from: ['wsts-forecast'] },
            { title: 'Memory', second: 'Keeps the data', icon: 'memory', slot: 2, value: '29%', from: ['wsts-forecast'] },
            { title: 'Analog', second: 'Turns sound and heat into signals', icon: 'wave', slot: 3, value: '11%', from: ['wsts-forecast'] },
            { title: 'Small processors', second: 'Run a PC or a washing machine', icon: 'cog', slot: 4, value: '11%', from: ['wsts-forecast'] },
            { title: 'Light', second: 'LEDs, lasers, cameras', icon: 'bulb', slot: 5, value: '5%', from: ['wsts-forecast'] },
            { title: 'Single switches', second: 'Turn power on and off', icon: 'switch', slot: 6, value: '4%', from: ['wsts-forecast'] },
            { title: 'Sensors', second: 'Fire an airbag', icon: 'eye', slot: 7, value: '3%', from: ['wsts-forecast'] },
          ],
        },
        { kind: 'notice', tone: 'caution', title: 'Memory could be 57% of 2026', second: ['A forecast.', 'Much of it is higher prices.'], from: ['wsts-forecast'] },
      ],
    },
    'market-now': {
      tile: 'US$796B, up 26%',
      credit: 'WSTS, US trade office',
      blocks: [
        {
          kind: 'card', label: 'Chips sold in 2025', figure: 'US$796B', note: 'Up 26% on 2024', from: ['wsts-history'],
          chart: {
            kind: 'years', unit: 'B', steps: [0, 500, 1000, 1500], soFar: { year: 2026, value: 1415.6, note: 'ten months' },
            rows: [[2015, 335.2], [2016, 338.9], [2017, 412.2], [2018, 468.8], [2019, 412.3], [2020, 440.4], [2021, 555.9], [2022, 574.1], [2023, 526.9], [2024, 630.5], [2025, 795.6]],
          },
        },
        { kind: 'notice', tone: 'caution', title: 'Much of 2026 is higher memory prices', second: 'Not only more chips.', from: ['wsts-forecast'] },
        {
          kind: 'card', title: 'Who buys, 2025', from: ['wsts-forecast'],
          chart: { kind: 'bars', rows: [
            { name: 'Asia Pacific', value: 55, text: '55%', slot: 1 }, { name: 'Americas', value: 32, text: '32%', slot: 3 }, { name: 'Europe', value: 7, text: '7%', slot: 4 }, { name: 'Japan', value: 6, text: '6%', slot: 7 },
          ] },
        },
        { kind: 'notice', tone: 'info', title: 'Taiwan makes over 90% of the most advanced chips', from: ['us-taiwan'] },
      ],
    },
    'where-it-could-go': {
      tile: '2030 guesses keep rising',
      credit: 'WSTS, PwC, news',
      notes: ['McKinsey also counts chips that firms design for their own use.'],
      blocks: [
        {
          kind: 'card', label: "One firm's guess for 2030", figure: 'US$1T, now 2.7T', note: 'PwC, a year apart', from: ['pwc', 'wsts-history', 'wsts-forecast', 'mckinsey-new', 'mckinsey-january'],
          chart: {
            kind: 'guesses', years: [2020, 2046], at: 2030, top: 3, unit: 'T',
            sold: [[2020, 0.4404], [2021, 0.5559], [2022, 0.5741], [2023, 0.5269], [2024, 0.6305], [2025, 0.7956]], ahead: [[2026, 1.8], [2027, 2.6]],
            guesses: [{ name: 'PwC', value: 2.69 }, { name: 'McKinsey', value: 2.3 }, { name: 'McKinsey, Jan', value: 1.6, older: true }, { name: 'PwC, last year', value: 1.03, older: true }],
          },
        },
        {
          kind: 'spans', from: ['pwc', 'mckinsey-new', 'deloitte-2036'], spans: [
            { label: '5 years', value: '2.3 to 2.7T', note: '2 firms', found: true }, { label: '10 years', value: 'No line', note: 'Not solid', found: false }, { label: '20 years', value: 'No line', note: 'Not found', found: false },
          ],
        },
        {
          kind: 'rows', title: 'Past guesses', group: 'learn', rows: [
            { title: 'US$697B in 2025', second: 'WSTS in 2024, and it was 796B', icon: 'page', tag: { label: 'Too low', kind: 'bad' }, from: ['wsts-2024', 'wsts-history'] },
            { title: 'US$1T in 2030', second: 'McKinsey in 2022, passed in 2026', icon: 'page', tag: { label: 'Too low', kind: 'bad' }, from: ['mckinsey-2022', 'wsts-history'] },
          ],
        },
        { kind: 'notice', tone: 'info', title: 'Two sellers guess too', second: ['TSMC says over US$1.5T in 2030, and ASML over US$1T.', 'Both gain if it is true.'], from: ['tsmc-2030', 'asml-2030'] },
      ],
    },
    'where-the-money-is': {
      tile: 'Memory swings the most',
      tileFromFirst: true,
      credit: 'Company reports',
      notes: [
        'Each dot is a company, best one named.', 'The ring is SK hynix in 2023.', "The red dot is Intel's chip factories, minus $58.", 'Samsung is its chip division only.', 'SUMCO, in materials, kept less than $1.', 'Years end at different times.',
      ],
      blocks: [
        {
          kind: 'card', label: 'Kept from each $100', figure: '\u2212$24 to $49', note: ['SK hynix, a memory maker.', 'Memory swings.'], from: ['hynix-2023', 'hynix-2025'],
          chart: { kind: 'swing', rows: [{ name: '2023', value: -24 }, { name: '2025', value: 49 }] },
        },
        {
          kind: 'spread', title: 'Latest year, step by step', reach: 80, rows: [
            { name: 'Design', icon: 'pen', dots: [
              { company: 'Nvidia', kept: 60, from: ['nvidia-accounts'] }, { company: 'Broadcom', kept: 51, from: ['broadcom-accounts'] }, { company: 'Arm', kept: 14, from: ['arm-accounts'] }, { company: 'AMD', kept: 11, from: ['amd-accounts'] },
            ] },
            { name: 'Design software', icon: 'page', dots: [{ company: 'Cadence', kept: 28, from: ['cadence-accounts'] }, { company: 'Synopsys', kept: 11, from: ['synopsys-accounts'] }] },
            { name: 'Materials', icon: 'disc', dots: [
              { company: 'Shin-Etsu', kept: 34, from: ['shinetsu-accounts'] }, { company: 'Entegris', kept: 14, from: ['entegris-accounts'] }, { company: 'SUMCO', kept: 0, text: 'less than $1', from: ['sumco-accounts'] },
            ] },
            { name: 'Machines', icon: 'cog', dots: [
              { company: 'Advantest', kept: 44, from: ['advantest-accounts'] }, { company: 'KLA', kept: 42, from: ['kla-accounts'] }, { company: 'Lam Research', kept: 35, from: ['lam-accounts'] }, { company: 'ASML', kept: 35, from: ['asml-accounts'] },
              { company: 'Applied Materials', kept: 32, from: ['amat-accounts'] }, { company: 'Tokyo Electron', kept: 26, from: ['tel-accounts'] }, { company: 'Teradyne', kept: 20, from: ['teradyne-accounts'] },
            ] },
            { name: 'Making for others', icon: 'factory', dots: [
              { company: 'TSMC', kept: 51, from: ['tsmc-accounts'] }, { company: 'SMIC', kept: 12, from: ['smic-accounts'] }, { company: 'GlobalFoundries', kept: 12, from: ['gf-accounts'] }, { company: "Intel's chip factories", kept: -58, from: ['intel-accounts'] },
            ] },
            { name: 'Packing, testing', icon: 'box', dots: [{ company: 'ASE', kept: 11, from: ['ase-accounts'] }, { company: 'Amkor', kept: 7, from: ['amkor-accounts'] }] },
            { name: 'Everyday, car chips', icon: 'switch', dots: [
              { company: 'Analog Devices', kept: 39, from: ['adi-accounts'] }, { company: 'Texas Instruments', kept: 34, from: ['ti-accounts'] }, { company: 'NXP', kept: 25, from: ['nxp-accounts'] }, { company: 'Infineon', kept: 14, from: ['infineon-accounts'] },
            ] },
            { name: 'Memory', icon: 'memory', slot: 2, dots: [
              { company: 'Micron', kept: 75, from: ['micron-accounts'] }, { company: 'SK hynix', kept: 49, from: ['hynix-2025'] }, { company: 'Samsung', kept: 19, from: ['samsung-accounts'] }, { company: 'SK hynix', kept: -24, was: '2023', from: ['hynix-2023'] },
            ] },
          ],
        },
      ],
    },
    companies: {
      credit: 'Company reports',
      blocks: [
        {
          kind: 'companies', title: 'Share of sales from chips', more: true, companies: [
            { symbol: 'NVDA', name: 'Nvidia', what: 'AI chips', share: null, from: ['nvidia-accounts'] },
            { symbol: 'AVGO', name: 'Broadcom', what: 'Chips and software', share: 70, from: ['broadcom-accounts'] },
            { name: 'Samsung', what: 'Memory, phones, screens', share: 39, from: ['samsung-accounts'] },
          ],
        },
        { kind: 'notice', tone: 'info', title: 'Two on the ASX', second: "Weebit Nano and BrainChip, both tiny and not on Lyra's list yet.", from: ['weebit', 'brainchip'] },
      ],
      all: {
        label: 'All {n} companies', blocks: [{
          kind: 'app-list', reasons: {
            ONTO: { why: 'Machines that check chips as they are made', from: ['onto'] },
            CAMT: { why: 'Machines that inspect and measure chips', from: ['camtek'] },
            AAPL: { why: 'Designs chips for its own products', from: ['apple'] },
            SNPS: { why: 'Software for designing chips', from: ['synopsys-accounts'] },
            ARM: { why: 'Licenses chip designs', from: ['arm-what', 'arm-accounts'] },
            TXN: { why: 'Everyday chips', from: ['ti-accounts'] },
            NVTS: { why: 'Chips that control power', from: ['navitas'] },
            AMKR: { why: 'Packs and tests finished chips', from: ['amkor-what', 'amkor-accounts'] },
            FORM: { why: 'Probes that test chips', from: ['formfactor'] },
            MKSI: { why: 'Instruments and chemicals for making chips', from: ['mks'] },
            ENTG: { why: 'Materials for making chips', from: ['entegris-accounts'] },
            GFS: { why: 'Makes chips for other firms', from: ['gf-what', 'gf-accounts'] },
          },
        }],
      },
    },
    'who-runs-them': {
      tile: '12 people named',
      credit: 'Company sites and notices, Wikipedia',
      notes: ['Initials only.', 'No photos are shown.'],
      blocks: [{ kind: 'people', people: [PEOPLE[0], PEOPLE[1], PEOPLE[2], PEOPLE[3], PEOPLE[4], PEOPLE[5]], more: true }],
      all: { label: 'All 12 companies', blocks: [{ kind: 'people', people: PEOPLE }] },
    },
    funds: {
      tile: '2 on the ASX',
      credit: 'Fund pages',
      notes: ['Cost: a year, for each $1,000.'],
      blocks: [
        { kind: 'funds', funds: [FUNDS[0], FUNDS[1], FUNDS[2], FUNDS[3]] },
        {
          kind: 'card', title: 'In the top five of how many funds', from: ['semi', 'smhg-sheet', 'smh', 'soxx', 'soxq', 'xsd', 'psi', 'ftxl', 'shoc', 'smhx', 'chps', 'dram'],
          chart: { kind: 'counts', of: 12, rows: [{ name: 'Broadcom', count: 10, slot: 1 }, { name: 'Micron', count: 9, slot: 3 }, { name: 'AMD', count: 9, slot: 4 }, { name: 'Nvidia', count: 9, slot: 5 }] },
        },
        {
          kind: 'card', title: 'Biggest in SEMI', more: true, from: ['semi'],
          chart: { kind: 'bars', rows: [
            { name: 'Broadcom', value: 14.5, text: '14.5%', slot: 1 }, { name: 'TSMC', value: 10.5, text: '10.5%', slot: 2 }, { name: 'Micron', value: 9.7, text: '9.7%', slot: 3 }, { name: 'AMD', value: 8.9, text: '8.9%', slot: 4 }, { name: 'Nvidia', value: 8.1, text: '8.1%', slot: 5 },
          ] },
        },
        { kind: 'notice', tone: 'caution', title: 'Three memory makers are 75% of DRAM', from: ['dram'] },
      ],
      all: {
        label: 'All 12 funds', blocks: [{ kind: 'funds', funds: FUNDS }],
        note: ['Cost: a year, for each $1,000.', 'This may not be every chip fund.', 'Funds that borrow to multiply the daily move are left out.'],
      },
    },
    'money-going-in': {
      tile: 'TSMC spent US$41B',
      credit: 'Company releases, government pages, news',
      blocks: [{
        kind: 'tabs', label: 'Kind of money', tabs: [
          { name: 'Factories', blocks: [
            {
              kind: 'card', label: 'Already spent', figure: 'US$40.9B', note: 'TSMC, in 2025', from: ['tsmc-accounts', 'micron-spent', 'intel-accounts', 'ti-accounts'], foot: ["Micron's is its year to September 2026, after government help.", 'The others are 2025.'],
              chart: { kind: 'bars', rows: [
                { name: 'TSMC', value: 40.9, text: 'US$40.9B', slot: 1 }, { name: 'Micron', value: 27.4, text: 'US$27.4B', slot: 1 }, { name: 'Intel', value: 17.7, text: 'US$17.7B', slot: 1 }, { name: 'Texas Inst.', value: 4.6, text: 'US$4.6B', slot: 1 },
              ] },
            },
            { kind: 'rows', title: 'Planned for one year', rows: PLANNED },
            { kind: 'rows', title: 'Long plans, no yearly split', rows: LONG_PLANS, more: true },
            { kind: 'notice', tone: 'info', title: 'Three different things, not one total', second: 'A plan can change.', from: ['tsmc-plan'] },
          ] },
          { name: 'Deals', blocks: [
            {
              kind: 'card', label: 'The biggest is not finished', figure: 'US$115B', note: 'Marvell for Lumentum, paid in shares', from: ['lumentum', 'intel-stake', 'intel-stake-paid', 'silicon-labs', 'ansys', 'ansys-agreed', 'ampere', 'ampere-agreed', 'nvidia-intel', 'groq', 'groq-paid'],
              chart: { kind: 'bubbles', groups: [
                { name: 'Agreed, not finished', finished: false, items: [
                  { value: 115, text: '$115B', name: 'Lumentum' }, { value: 8.9, text: '$8.9B', name: 'US stake in Intel, part paid' }, { value: 7.5, text: '$7.5B', name: 'Silicon Labs' },
                ] },
                { name: 'Finished', finished: true, items: [{ value: 35, text: '$35B', name: 'Ansys' }, { value: 6.5, text: '$6.5B', name: 'Ampere' }, { value: 5, text: '$5B', name: 'Nvidia shares in Intel' }] },
                { name: 'A licence, not the company', finished: true, slot: 7, items: [{ value: 13, text: '$13B paid', name: "Nvidia, to use Groq's technology" }] },
              ] },
            },
            {
              kind: 'rows', title: 'Joined a stock market in 2026', rows: [
                { title: 'SK hynix', second: 'Its second listing, New York, July', icon: 'up', value: 'US$26.5B', from: ['hynix-listing', 'hynix-second'] },
                { title: 'CXMT', second: 'Shanghai, July', icon: 'up', value: 'US$8.6B', valueNote: 'at least', from: ['cxmt-listing'] },
                { title: 'Cerebras', second: 'New York, May', icon: 'up', value: 'US$5.6B', from: ['cerebras-listing'] },
              ],
            },
          ] },
          { name: 'Governments', blocks: [
            {
              kind: 'rows', group: 'learn', rows: [
                { title: 'United States', second: 'Set aside by law', icon: 'landmark', value: 'US$50B', from: ['us-chips'] },
                { title: 'European Union', second: 'A target, to 2030', icon: 'landmark', value: 'Over \u20ac43B', from: ['eu-chips'] },
                { title: 'China', second: 'Third chip fund, 2024', icon: 'landmark', value: '344B yuan', from: ['china-fund'] },
                { title: 'South Korea', second: 'A plan, five years', icon: 'landmark', value: '21T won', from: ['korea-fund'] },
                { title: 'Taiwan', second: 'A plan, 2024 to 2033', icon: 'landmark', value: 'NT$300B', from: ['taiwan-plan'] },
                { title: 'Australia', second: 'No plan found, two stakes', icon: 'landmark', value: 'A$60M', valueNote: 'and A$38.5M', from: ['sqc', 'syenta'] },
              ],
            },
            { kind: 'notice', tone: 'info', title: 'These are not one total', second: 'Some is spent, some is a plan, and the years differ.', from: ['us-chips', 'korea-fund'] },
          ] },
        ],
      }],
      all: {
        label: 'All six makers', note: ['Three different things, not one total.', 'Samsung and SK hynix report in won.', 'Years end at different times.'], blocks: [
          {
            kind: 'rows', title: 'Already spent', rows: [
              { title: 'TSMC', second: '2025', icon: 'factory', value: 'US$40.9B', from: ['tsmc-accounts'] },
              { title: 'Samsung', second: '2025, on chips', icon: 'factory', value: '47.5T won', from: ['samsung-spent'] },
              { title: 'SK hynix', second: '2025', icon: 'factory', value: '30.2T won', from: ['hynix-spent'] },
              { title: 'Micron', second: 'Year to September 2026', icon: 'factory', value: 'US$27.4B', from: ['micron-spent'] },
              { title: 'Intel', second: '2025, down from US$25.1B', icon: 'factory', value: 'US$17.7B', from: ['intel-accounts'] },
              { title: 'Texas Instruments', second: '2025', icon: 'factory', value: 'US$4.6B', from: ['ti-accounts'] },
            ],
          },
          {
            kind: 'rows', title: 'Planned for one year', rows: [
              ...PLANNED,
              { title: 'Samsung', second: '2026, on chips', icon: 'calendar', value: 'About 76.8T won', from: ['samsung-plan'] },
              { title: 'SK hynix', second: '2026, a news forecast', icon: 'calendar', value: 'High 40s', valueNote: 'trillion won', from: ['hynix-spent'] },
            ],
          },
          {
            kind: 'rows', title: 'Long plans, no yearly split', rows: [
              ...LONG_PLANS,
              { title: 'SK hynix', second: 'Two sites in Korea, 54T approved', icon: 'clock', value: '700T won', from: ['hynix-long'] },
              { title: 'Texas Instruments', second: 'Seven US factories', icon: 'clock', value: 'Over US$60B', from: ['ti-long'] },
            ],
          },
        ],
      },
    },
    'what-could-go-wrong': {
      tile: 'Sales fell twice',
      credit: 'WSTS, company reports, US trade office',
      blocks: [
        {
          kind: 'card', line: 'Wrong if AI spending pauses, or memory catches up with demand', foot: 'World chip sales, change on the year before.', from: ['wsts-history', 'wsts-forecast'],
          chart: { kind: 'changes', rows: [[2016, 1], [2017, 22], [2018, 14], [2019, -12], [2020, 7], [2021, 26], [2022, 3], [2023, -8], [2024, 20], [2025, 26]] },
        },
        {
          kind: 'rows', title: "What's next", rows: [
            { title: 'Silicon Labs deal', second: 'Expected by then', when: { top: 'Jun', bottom: '2027', sure: false }, from: ['silicon-labs'] },
            { title: 'Lumentum deal', second: 'Expected by then', when: { top: 'Jun', bottom: '2028', sure: false }, from: ['lumentum'] },
          ],
        },
        {
          kind: 'rows', title: 'It has happened before', group: 'practice', more: true, rows: [
            { title: 'A sale can be blocked', second: 'Cost Nvidia US$4.5B', icon: 'warning', from: ['h20'] },
            { title: 'One island', second: 'Taiwan, over 90% of the most advanced chips', icon: 'globe', from: ['us-taiwan'] },
            { title: 'One customer', second: "19% of TSMC's sales", icon: 'people', from: ['tsmc-report'] },
          ],
        },
      ],
      all: {
        label: 'Sites to follow', credit: 'The sites themselves', note: ['Outside sources, free to read.', 'Places to read, not reasons to buy or sell.'], blocks: [{ kind: 'rows', rows: [
          { title: 'WSTS', second: 'World chip sales, monthly', url: 'https://www.wsts.org/67/Historical-Billings-Report', from: ['site-wsts'] },
          { title: 'Semiconductor Industry Association', second: 'US sales and policy', url: 'https://www.semiconductors.org', from: ['site-sia'] },
          { title: 'US chips programme', second: 'US awards and changes to them', url: 'https://www.nist.gov/chips/chips-news-releases', from: ['site-chips'] },
          { title: "Korea's trade ministry", second: 'Chip exports, an early sign for memory', url: 'https://english.motir.go.kr/eng/article/EATCLdfa319ada', from: ['site-korea'] },
          { title: 'TSMC monthly sales', second: "The biggest maker's sales", url: 'https://investor.tsmc.com/english/monthly-revenue/2026', from: ['site-tsmc'] },
          { title: "Taiwan's economy ministry", second: 'Export orders, monthly', url: 'https://www.moea.gov.tw/Mns/dos_e/home/Home.aspx', from: ['site-taiwan'] },
          { title: 'Semiconductor Engineering', second: 'How chips are made', url: 'https://semiengineering.com', from: ['site-semieng'] },
          { title: 'EE Times', second: 'Industry news', url: 'https://www.eetimes.com', from: ['site-eetimes'] },
          { title: 'Semiconductor Digest', second: 'Factory and equipment news', url: 'https://www.semiconductor-digest.com', from: ['site-digest'] },
          { title: "Tom's Hardware", second: 'Chip products, for general readers', url: 'https://www.tomshardware.com', from: ['site-toms'] },
        ] }],
      },
    },
  },
});
