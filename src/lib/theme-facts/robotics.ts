import { themeFacts, type FactFund, type FactPerson, type FactRow } from './types';

/**
 * Robotics' facts, as gathered and read on 25 December 2026. Copied from ROBOTICS-FACTS.md beside the drawing; a
 * figure with no source there is not here, so the drawing's split of robots by region is left out.
 *
 * Kept apart on purpose: factory robots, which are a full count, and every other kind, which is what a sample of
 * makers reported; robots sold in a year and robots in use; and a company's robot business and the whole company.
 */
const NO_DATE = 'no date on the page';

const PEOPLE = [
  // Resigned on 12 November 2026 and was brought back on 23 November.
  { name: 'Jensen Huang', company: 'Nvidia', role: 'Founder, left 12 Nov, back 23 Nov', symbol: 'NVDA', from: ['nvidia-huang', 'nvidia-back'] },
  { name: 'Wang Xingxing', company: 'Unitree', role: 'Founder and chief', from: ['unitree-about'] },
  { name: 'Kenji Yamaguchi', company: 'Fanuc', role: 'President and chief', from: ['fanuc-profile'] },
  { name: 'Dave Rosa', company: 'Intuitive Surgical', role: 'Chief since July 2025', symbol: 'ISRG', from: ['intuitive-rosa'] },
  { name: 'Rohit Prasad', company: 'Boston Dynamics', role: 'Chief since October 2026', from: ['boston-prasad'] },
  { name: 'Brett Adcock', company: 'Figure', role: 'Founder and chief', from: ['figure-round'] },
  { name: 'Tekedra Mawakana', company: 'Waymo', role: 'Joint chief since April 2021', from: ['waymo-about'] },
  { name: 'Dmitri Dolgov', company: 'Waymo', role: 'Joint chief since April 2021', from: ['waymo-about'] },
  { name: 'Hiroshi Ogasawara', company: 'Yaskawa', role: 'Chairman, president again since May 2026', from: ['yaskawa-people'] },
  { name: 'Morten Wierod', company: 'ABB', role: 'Chief since August 2024', from: ['abb-results'] },
  { name: 'Tetsuya Nakano', company: 'Keyence', role: 'President since December 2025', from: ['keyence-people'] },
  { name: 'Greg Smith', company: 'Teradyne', role: 'Chief since February 2023', symbol: 'TER', from: ['teradyne-people'] },
  { name: 'Rick Cohen', company: 'Symbotic', role: 'Chairman and chief', symbol: 'SYM', from: ['symbotic-accounts'] },
  { name: 'Zhou Jian', company: 'UBTech', role: 'Chairman and chief', from: ['ubtech-accounts'] },
  { name: 'Peggy Johnson', company: 'Agility Robotics', role: 'Chief since March 2024', from: ['agility-johnson'] },
  { name: 'Christoph Schell', company: 'KUKA', role: 'Chief since July 2025', from: ['kuka-people'] },
] as const satisfies readonly FactPerson<string>[];

const FUNDS = [
  {
    code: 'RBTZ', exchange: 'ASX', name: 'Betashares Global Robotics and Artificial Intelligence', costPct: 0.57, companies: 79, topFivePct: 42, holdingsOn: '23 Dec', from: ['rbtz'],
    largest: [{ name: 'Intuitive Surgical', pct: 10.5 }, { name: 'Fanuc', pct: 9.3 }, { name: 'Keyence', pct: 8.6 }, { name: 'ABB', pct: 7.6 }, { name: 'Nvidia', pct: 5.6 }],
  },
  {
    code: 'ROBO', exchange: 'ASX', name: 'Global X ROBO Global Robotics and Automation', costPct: 0.69, companies: 79, topFivePct: 10, holdingsOn: '30 Nov', from: ['robo-au', 'robo-au-sheet'],
    largest: [{ name: 'Intuitive Surgical', pct: 2.4 }, { name: 'PTC', pct: 2 }, { name: 'Fanuc', pct: 1.8 }, { name: 'Emerson', pct: 1.8 }, { name: 'Rockwell', pct: 1.8 }],
  },
  {
    code: 'HMND', exchange: 'ASX', name: 'Global X Humanoid Robotics', costPct: 0.57, companies: 30, topFivePct: 29, holdingsOn: '23 Dec', from: ['hmnd'],
    largest: [{ name: 'CMES', pct: 6.6 }, { name: 'Rainbow', pct: 6 }, { name: 'Ecovacs', pct: 5.6 }, { name: 'KNR', pct: 5.6 }, { name: 'Leader Harmonious', pct: 5.5 }],
  },
  {
    code: 'BOTZ', exchange: 'US', name: 'Global X Robotics and Artificial Intelligence', costPct: 0.68, companies: 61, topFivePct: 43, holdingsOn: '31 Aug', from: ['botz'],
    largest: [{ name: 'Keyence', pct: 10.8 }, { name: 'Nvidia', pct: 9.6 }, { name: 'ABB', pct: 9.2 }, { name: 'Fanuc', pct: 7.7 }, { name: 'Intuitive Surgical', pct: 6.1 }],
  },
  { code: 'ROBO', exchange: 'US', name: 'ROBO Global Robotics and Automation', costPct: 0.95, companies: 79, holdingsOn: '30 Sep', from: ['robo-us'], largest: [{ name: 'Intuitive Surgical', pct: 1.9 }, { name: 'Harmonic Drive', pct: 1.8 }, { name: 'Celestica', pct: 1.7 }] },
  { code: 'ROBT', exchange: 'US', name: 'First Trust Nasdaq AI and Robotics', costPct: 0.65, companies: 110, holdingsOn: '23 Dec', from: ['robt'], largest: [{ name: 'MiniMax', pct: 3.1 }, { name: 'AeroVironment', pct: 2 }, { name: 'Cisco', pct: 2 }] },
  { code: 'ARKQ', exchange: 'US', name: 'ARK Autonomous Technology and Robotics', costPct: 0.75, companies: 36, holdingsOn: '24 Dec', from: ['arkq'], largest: [{ name: 'Tesla', pct: 13.3 }, { name: 'SpaceX', pct: 11.1 }, { name: 'Kratos', pct: 5.1 }] },
  { code: 'KOID', exchange: 'US', name: 'KraneShares Humanoid Robotics and Physical AI', costPct: 0.69, companies: 50, holdingsOn: '23 Dec', from: ['koid'], largest: [{ name: 'Unitree', pct: 2.8 }, { name: 'Shuanghuan', pct: 2.7 }, { name: 'Keli Sensing', pct: 2.6 }] },
  { code: 'HUMN', exchange: 'US', name: 'Roundhill Humanoid Robotics', costPct: 0.75, companies: 42, holdingsOn: '30 Sep', from: ['humn'], largest: [{ name: 'Unitree', pct: 6 }, { name: 'Tesla', pct: 5.8 }, { name: 'Harmonic Drive', pct: 5.7 }] },
  { code: 'BOTT', exchange: 'US', name: 'Themes Humanoid Robotics', costPct: 0.35, companies: 31, holdingsOn: '24 Dec', from: ['bott'], largest: [{ name: 'Rainbow', pct: 6.8 }, { name: 'Ecovacs', pct: 5.7 }, { name: 'KNR', pct: 5.6 }] },
  { code: 'RTOO', exchange: 'US', name: 'VistaShares Robotics Supercycle', costPct: 0.75, companies: 58, holdingsOn: '23 Dec', from: ['rtoo'], largest: [{ name: 'Yaskawa', pct: 4.3 }, { name: 'AutoStore', pct: 4.1 }, { name: 'Harmonic Drive', pct: 3.7 }] },
] as const satisfies readonly FactFund<string>[];

const GOVERNMENTS = [
  { title: 'Japan', second: 'Up to \u00a51 trillion, depending on results', icon: 'landmark', from: ['japan-plan'] },
  { title: 'South Korea', second: '2.3 trillion won, planned', icon: 'landmark', from: ['korea-plan'] },
  { title: 'Australia', second: 'Robots that build solar farms', icon: 'landmark', value: 'A$31.1M', from: ['arena'] },
] as const satisfies readonly FactRow<string>[];

export const robotics = themeFacts({
  slug: 'robotics-automation',
  icon: 'robot',
  checked: '2026-12-25',
  sources: {
    'ifr-industrial': { name: 'IFR, what counts as a factory robot', url: 'https://ifr.org/img/worldrobotics/Sources___Methods_WR_2026_-_Industrial_Robots.pdf', dated: '24 Sep 2026' },
    'ifr-service': { name: 'IFR, what counts as any other robot', url: 'https://ifr.org/img/worldrobotics/Definition_Service_Robots_2026.pdf', dated: '2026' },
    'ifr-summary': { name: 'IFR, World Robotics 2026', url: 'https://ifr.org/img/worldrobotics/Executive_Summary_WR_2026_-_Industrial_Robots.pdf', dated: '24 Sep 2026' },
    'ifr-slides': { name: 'IFR, World Robotics 2026 slides', url: 'https://ifr.org/downloads/press_docs/Market_Presentation_WR_Press_Conference_2026.pdf', dated: '24 Sep 2026' },
    'ifr-surgical': { name: 'IFR, on robots outside factories', url: 'https://ifr.org/ifr-press-releases/news/global-sales-of-professional-service-robots-surge-24-percent', dated: '30 Sep 2026' },
    'ifr-million': { name: 'IFR, on China and 2029', url: 'https://ifr.org/ifr-press-releases/news/five-million-robots-now-operate-in-factories-globally', dated: '24 Sep 2026' },
    'ifr-2022': { name: 'IFR, its 2022 forecast', url: 'https://ifr.org/img/worldrobotics/Executive_Summary_WR_Industrial_Robots_2022.pdf', dated: '2022' },
    'ifr-2025': { name: 'IFR, its 2025 forecast', url: 'https://ifr.org/img/worldrobotics/Executive_Summary_WR_2025_Industrial_Robots.pdf', dated: '2025' },
    'ifr-2019': { name: 'IFR, its 2019 forecast', url: 'https://ifr.org/downloads/press2018/Executive_Summary_WR_2019_Industrial_Robots.pdf', dated: '2019' },
    osha: { name: 'US workplace safety agency', url: 'https://www.osha.gov/otm/section-4-safety-hazards/chapter-4', dated: NO_DATE },
    'amazon-robots': { name: 'Amazon, on its robots', url: 'https://www.aboutamazon.com/news/operations/amazon-million-robots-ai-foundation-model', dated: '30 Jun 2025' },
    'agility-digit': { name: 'Agility Robotics, on its humanoid', url: 'https://www.agilityrobotics.com/content/agility-robotics-highlights-commercial-momentum-and-growing-enterprise-demand-for-digit-humanoid-robot', dated: '26 Oct 2026' },

    interact: { name: 'Interact Analysis, on 2035', url: 'https://interact-analysis.prezly.com/humanoid-robot-revenue-to-reach-15bn-by-2035', dated: '21 May 2026' },
    'morgan-2030': { name: 'Longbridge, on Morgan Stanley', url: 'https://longbridge.com/en/news/309693595', dated: '24 Dec 2026', how: 'news report' },
    'goldman-2035': { name: 'Longbridge, on Goldman Sachs', url: 'https://longbridge.com/en/news/307151654', dated: '2026', how: 'news report' },
    bofa: { name: 'BofA Institute, on humanoids', url: 'https://institute.bankofamerica.com/content/dam/transformation/physical-ai-part-2.pdf', dated: '12 Mar 2026' },
    berger: { name: 'Roland Berger, on humanoids', url: 'https://content.rolandberger.com/hubfs/07_presse/Roland_Berger_Humanoid_Robots_2026.pdf', dated: 'April 2026' },
    'ubs-2050': { name: 'Yicai, on UBS', url: 'https://www.yicaiglobal.com/news/300-million-humanoid-robots-to-roam-the-globe-by-2050-ubs-report-says', dated: '10 Jul 2025', how: 'news report' },

    'nvidia-accounts': { name: 'Nvidia, yearly accounts', url: 'https://investor.nvidia.com/news/press-release-details/2026/NVIDIA-Announces-Financial-Results-for-Fourth-Quarter-and-Fiscal-2026/default.aspx', dated: 'year to 25 Jan 2026' },
    'keyence-accounts': { name: 'Keyence, yearly accounts', url: 'https://www.keyence.co.jp/pdf/AnnualReport_2026_en.pdf', dated: 'year to 20 Mar 2026' },
    'cognex-accounts': { name: 'Cognex, 2025 accounts', url: 'https://s2.q4cdn.com/773500753/files/doc_earnings/2025/q4/earnings-result/cognex-press-release-q4-25.pdf', dated: 'year to December 2025' },
    'hesai-accounts': { name: 'Hesai, 2025 accounts', url: 'https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0424/2026042402278.pdf', dated: 'year to December 2025' },
    'harmonic-accounts': { name: 'Harmonic Drive Systems, yearly accounts', url: 'https://disclosure2dl.edinet-fsa.go.jp/searchdocument/pdf/S100YBHC.pdf', dated: 'year to 31 Mar 2026' },
    'nabtesco-accounts': { name: 'Nabtesco, 2025 accounts', url: 'https://disclosure2dl.edinet-fsa.go.jp/searchdocument/pdf/S100Z4C8.pdf', dated: 'year to December 2025' },
    'fanuc-accounts': { name: 'Fanuc, yearly accounts', url: 'https://www.fanuc.co.jp/en/ir/announce/pdf/2026/financialresult202603_e.pdf', dated: 'year to 31 Mar 2026' },
    'abb-accounts': { name: 'ABB, 2025 accounts', url: 'https://library.e.abb.com/public/efa424a5e55545ef99275bfafc6ff638/ABB-Q4-2025-financial-information.pdf', dated: 'year to December 2025' },
    'yaskawa-accounts': { name: 'Yaskawa, yearly accounts', url: 'https://www.yaskawa-global.com/wp-content/uploads/2026/04/20260410_en.pdf', dated: 'year to 28 Feb 2026' },
    'kuka-accounts': { name: 'KUKA, 2025 accounts', url: 'https://www.kuka.com/-/media/kuka-corporate/documents/ir/reports-and-presentations/en/annual-report/annual-report-2025.pdf?rev=976c550c73cb44ed8e175c0737a7e471&hash=F146AD9FE41AA850882107795E114E8B', dated: 'year to December 2025' },
    'teradyne-accounts': { name: 'Teradyne, 2025 accounts', url: 'https://investors.teradyne.com/sec-filings/all-sec-filings/content/0001193125-26-127510/0001193125-26-127510.pdf', dated: 'year to December 2025' },
    'doosan-accounts': { name: 'Daum, on Doosan Robotics', url: 'https://v.daum.net/v/20260219151524516', dated: '19 Feb 2026', how: 'news report' },
    'autostore-accounts': { name: 'AutoStore, 2025 accounts', url: 'https://mb.cision.com/Public/20851/4306434/b8eb682cc90c4c79.pdf', dated: 'year to December 2025' },
    'daifuku-accounts': { name: 'Daifuku, 2025 accounts', url: 'https://www.daifuku.com/ir/assets/FY2025Q4e.pdf', dated: 'year to December 2025' },
    'symbotic-accounts': { name: 'Symbotic, yearly accounts', url: 'https://finviz.com/news/426405/symbotic-reports-fourth-quarter-and-fiscal-year-2026-results', dated: 'year to 26 Sep 2026', how: 'reprinted' },
    'intuitive-accounts': { name: 'Intuitive Surgical, 2025 accounts', url: 'https://www.biospace.com/press-releases/intuitive-announces-fourth-quarter-earnings', dated: 'year to December 2025', how: 'reprinted' },
    'unitree-accounts': { name: 'Unitree, its prospectus', url: 'https://dataclouds.cninfo.com.cn/sjother2/documents/2026/2026-05-25/3d7fc0538abe281340a95c9c77a90525.pdf', dated: '25 May 2026' },
    'ubtech-accounts': { name: 'UBTech, 2025 accounts', url: 'https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0331/2026033102607.pdf', dated: 'year to December 2025' },
    'pony-accounts': { name: 'Pony AI, 2025 accounts', url: 'https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0326/2026032601304.pdf', dated: 'year to December 2025' },
    'aurora-accounts': { name: 'Aurora, letter to shareholders', url: 'https://ir.aurora.tech/_assets/_34bf7c715e4760047d5e07c538ed5bb5/aurora/db/956/10012/shareholder_letter/25Q4+Shareholder+Letter.pdf', dated: 'year to December 2025' },
    'ats-accounts': { name: 'ATS, yearly accounts', url: 'https://s201.q4cdn.com/979379719/files/doc_earnings/2026/q4/earnings-result/Q4-26-Press-Release.pdf', dated: 'year to 31 Mar 2026' },
    'hirata-accounts': { name: 'Hirata, yearly accounts', url: 'https://finance-frontend-pc-dist.west.edge.storage-yahoo.jp/disclosure/20260514/20260514534286.pdf', dated: 'year to 31 Mar 2026' },

    serve: { name: 'Serve Robotics, what it does', url: 'https://www.serverobotics.com/', dated: NO_DATE },
    procept: { name: 'PROCEPT BioRobotics, what it makes', url: 'https://www.procept-biorobotics.com/', dated: NO_DATE },
    regal: { name: 'Regal Rexnord, what it makes', url: 'https://investors.regalrexnord.com/', dated: NO_DATE },
    ambarella: { name: 'Ambarella, its chips for robots', url: 'https://www.ambarella.com/products/aiot-industrial-robotics/', dated: NO_DATE },
    amprius: { name: 'Amprius, what it makes', url: 'https://amprius.com/', dated: NO_DATE },

    'nvidia-huang': { name: 'Nvidia, on Jensen Huang', url: 'https://nvidianews.nvidia.com/bios/jensen-huang', dated: NO_DATE },
    'nvidia-back': { name: 'Nvidia, its notice', url: 'https://nvidianews.nvidia.com/news/nvidia-board-reinstates-jensen-huang-as-president-ceo-and-board-director', dated: '23 Nov 2026' },
    'unitree-about': { name: 'Unitree, about the company', url: 'https://www.unitree.com/about', dated: NO_DATE },
    'fanuc-profile': { name: 'Fanuc, company profile', url: 'https://www.fanuc.co.jp/en/profile/booklet/pdf/corporateprofile202603_e.pdf', dated: 'March 2026' },
    'intuitive-rosa': { name: 'MedTech Dive, on Intuitive Surgical', url: 'https://www.medtechdive.com/news/Intuitive-Surgical-robot-Rosa-CEO-Guthart-transition/748240/', dated: 'May 2025', how: 'news report' },
    'boston-prasad': { name: 'Boston Dynamics, its notice', url: 'https://bostondynamics.com/news/boston-dynamics-appoints-rohit-prasad-as-chief-executive-officer/', dated: 'from 7 Oct 2026' },
    'figure-round': { name: 'Figure, its 2025 round', url: 'https://www.prnewswire.com/news-releases/figure-exceeds-1b-in-series-c-funding-at-39b-post-money-valuation-302556936.html', dated: 'September 2025' },
    'waymo-about': { name: 'Waymo, about the company', url: 'https://waymo.com/about/', dated: NO_DATE },
    'yaskawa-people': { name: 'Yaskawa, its directors', url: 'https://www.yaskawa-global.com/company/profile/directors', dated: 'September 2026' },
    'abb-results': { name: 'ABB, yearly results', url: 'https://library.e.abb.com/public/17c5f84dedb946478c22ba1e00f5673e/ABB-Q4-2025-press-release-English.pdf', dated: 'January 2026' },
    'keyence-people': { name: 'Keyence, its officers', url: 'https://www.keyence.co.jp/investor/en/compliance/officers.jsp', dated: NO_DATE },
    'teradyne-people': { name: 'Teradyne, its leaders', url: 'https://investors.teradyne.com/company-information/executive-team', dated: NO_DATE },
    'agility-johnson': { name: 'Agility Robotics, its notice', url: 'https://www.agilityrobotics.com/content/agility-robotics-appoints-peggy-johnson-as-chief-executive-officer', dated: 'from 4 Mar 2024' },
    'kuka-people': { name: 'KUKA, its board', url: 'https://www.kuka.com/en-be/company/about-kuka/management/executive-board', dated: NO_DATE },

    rbtz: { name: 'Betashares, on RBTZ', url: 'https://www.betashares.com.au/fund/global-robotics-and-artificial-intelligence-etf/', dated: '23 Dec 2026' },
    'robo-au': { name: 'Global X, on ROBO', url: 'https://www.globalxetfs.com.au/funds/robo/', dated: '23 Dec 2026' },
    'robo-au-sheet': { name: 'Global X, ROBO fact sheet', url: 'https://files.globalxetfs.com.au/ROBO_Factsheet_ea1ca32c9d.pdf', dated: '30 Nov 2026' },
    hmnd: { name: 'Global X, on HMND', url: 'https://www.globalxetfs.com.au/funds/hmnd/', dated: '23 Dec 2026' },
    botz: { name: 'Global X, BOTZ fact sheet', url: 'https://assets.globalxetfs.com/funds/documents/botz/Fact-Sheet_BOTZ.pdf', dated: '31 Aug 2026' },
    'robo-us': { name: 'ROBO Global, US fund fact sheet', url: 'https://7764048.fs1.hubspotusercontent-na1.net/hubfs/7764048/Factsheets/ETF/ROBO%20ETF/ROBO%20ETF%20Factsheet.pdf', dated: '30 Sep 2026' },
    robt: { name: 'First Trust, on ROBT', url: 'https://www.ftportfolios.com/Retail/Etf/EtfSummary.aspx?Ticker=ROBT', dated: '23 Dec 2026' },
    arkq: { name: 'ARK, what ARKQ holds', url: 'https://assets.ark-funds.com/fund-documents/funds-etf-csv/ARK_AUTONOMOUS_TECH._%26_ROBOTICS_ETF_ARKQ_HOLDINGS.csv', dated: '24 Dec 2026' },
    koid: { name: 'KraneShares, on KOID', url: 'https://kraneshares.com/etf/koid/', dated: '23 Dec 2026' },
    humn: { name: 'Roundhill, HUMN fact sheet', url: 'https://www.roundhillinvestments.com/assets/pdfs/humn_factsheet.pdf', dated: '30 Sep 2026' },
    bott: { name: 'Themes, on BOTT', url: 'https://themesetfs.com/etfs/bott', dated: '24 Dec 2026' },
    rtoo: { name: 'VistaShares, on RTOO', url: 'https://www.vistashares.com/etf/rtoo', dated: '23 Dec 2026' },

    'waymo-round': { name: 'Waymo, its 2026 round', url: 'https://waymo.com/blog/2026/02/waymo-raises-usd16-billion-investment-round', dated: 'February 2026' },
    wayve: { name: 'Tech.eu, on Wayve', url: 'https://tech.eu/2026/02/25/wayve-raises-12b-at-86b-valuation-to-scale-embodied-ai-for-autonomous-driving/', dated: '25 Feb 2026', how: 'news report' },
    figure: { name: 'Figure, on its round', url: 'https://www.figure.ai/news/series-c', dated: 'September 2025' },
    skild: { name: 'Skild AI, on its round', url: 'https://www.skild.ai/blogs/series-c', dated: '14 Jan 2026' },
    neura: { name: 'Tech.eu, on Neura Robotics', url: 'https://tech.eu/2026/06/10/neura-robotics-secures-up-to-14b-series-c-to-scale-physical-ai-and-cognitive-robotics-platform/', dated: '10 Jun 2026', how: 'news report' },
    physical: { name: 'SiliconANGLE, on Physical Intelligence', url: 'https://siliconangle.com/2026/12/16/physical-intelligence-a-startup-building-ai-brains-for-real-world-robots-raises-1-5b-in-funding/', dated: '16 Dec 2026', how: 'news report' },
    apptronik: { name: 'Apptronik, on its round', url: 'https://www.apptronik.com/news-collection/apptronik-closes-over-935-million-series-a', dated: '11 Feb 2026' },
    mind: { name: 'AI Brief, on Mind Robotics', url: 'https://dailyaibrief.com/news/rivian-spinoff-mind-robotics-raises-400-million-valued-3-4-billion-WzAL9Vbh', dated: 'May 2026', how: 'news report' },
    'abb-deal': { name: 'ABB, on the sale to SoftBank', url: 'https://resources.news.e.abb.com/attachments/published/140154/en-US/0A15DBC92198/20261105_Update_on_divestment_of_ABB_Robotics_EN.pdf', dated: '5 Nov 2026' },
    'softbank-deal': { name: 'SoftBank, on the ABB sale', url: 'https://group.softbank/media/Project/sbg/sbg/news/press/2026/20261106/pdf/20261106_en.pdf', dated: '6 Nov 2026' },
    hyundai: { name: 'Financial News, on Boston Dynamics', url: 'https://en.fnnews.com/news/202611170803502912', dated: '17 Nov 2026', how: 'news report' },
    fauna: { name: 'The Next Web, on Amazon', url: 'https://thenextweb.com/news/amazon-acquires-fauna-robotics-and-its-approachable-humanoid-sprout', dated: 'March 2026', how: 'news report' },
    assured: { name: 'The Daily Star, on Meta', url: 'https://www.thedailystar.net/news/tech-startup/news/meta-acquires-humanoid-robotics-firm-assured-robot-intelligence-4167286', dated: '4 May 2026', how: 'news report' },
    'unitree-listing': { name: 'The Next Web, on Unitree', url: 'https://thenextweb.com/news/unitree-humanoid-robot-shanghai-ipo', dated: '17 Aug 2026', how: 'news report' },
    'agility-listing': { name: 'Agility Robotics, on its listing', url: 'https://www.agilityrobotics.com/content/agility-robotics-and-churchill-capital-corp-xi-complete-business-combination', dated: '4 Nov 2026' },

    'japan-plan': { name: "GMA News, on Japan's plan", url: 'https://www.gmanetwork.com/news/scitech/technology/993489/japan-sovereign-ai-robots/story/', dated: 'July 2026', how: 'news report' },
    'korea-plan': { name: "Korea JoongAng Daily, on Korea's plan", url: 'https://www.koreajoongangdaily.com/business/korea-to-spend-23-trillion-won-through-2030-on-fullstack-humanoid-development/12847139', dated: '27 Aug 2026', how: 'news report' },
    arena: { name: 'ARENA, on solar robots', url: 'https://arena.gov.au/news/australian-made-solar-robots-move-towards-commercial-scale-with-32-3-million-in-arena-funding/', dated: 'October 2026' },
    'china-plan': { name: 'Chinese government, on its start-up fund', url: 'https://english.www.gov.cn/news/202602/28/content_WS69a23bb8c6d00ca5f9a09638.html', dated: '28 Feb 2026' },
    'eu-plan': { name: 'European Commission, on AI funding', url: 'https://digital-strategy.ec.europa.eu/en/news/commission-launches-over-eu290-million-boost-eu-tech-sovereignty-and-beyond', dated: '17 Nov 2026' },
    'us-order': { name: 'White House, on imported robots', url: 'https://www.whitehouse.gov/fact-sheets/2026/10/fact-sheet-president-donald-j-trump-adjusts-imports-of-robotics-industrial-machinery-and-their-parts-and-components-into-the-united-states/', dated: '28 Oct 2026' },

    'japan-orders': { name: "Seisanzai Japan, on Japan's orders", url: 'https://seisanzai-japan.com/article/p4823/', dated: '11 Jun 2024', how: 'news report' },
    'china-bubble': { name: 'Xinhua, on too many makers', url: 'https://english.news.cn/20251127/21a8eeec3f9a428ca98e0e05db250e16/c.html', dated: '27 Nov 2025', how: 'news report' },
    'site-ifr': { name: 'IFR, its releases', url: 'https://ifr.org/ifr-press-releases', dated: 'several a year' },
    'site-jara': { name: 'Japan Robot Association', url: 'https://www.jara.jp/e/data/quarterly.html', dated: 'every three months' },
    'site-a3': { name: 'A3, the North American robot body', url: 'https://www.automate.org', dated: 'every three months' },
    'site-spectrum': { name: 'IEEE Spectrum', url: 'https://spectrum.ieee.org/topic/robotics/', dated: 'several times a week' },
    'site-ran': { name: 'Robotics and Automation News', url: 'https://roboticsandautomationnews.com', dated: 'daily' },
    'site-humanoids': { name: 'Humanoids Daily', url: 'https://humanoidsdaily.com', dated: 'daily' },
    'site-rag': { name: 'Robotics Australia Group', url: 'https://www.roboausnet.com.au', dated: NO_DATE },
    'site-cobotics': { name: 'Australian Cobotics Centre', url: 'https://www.australiancobotics.org', dated: 'a few times a month' },
  },
  parts: {
    'what-it-is': {
      tile: 'Machines that sense and move',
      credit: 'IFR, the robot industry body',
      blocks: [
        {
          kind: 'picture', picture: 'arm', keys: [{ name: 'Brain', tone: 7 }, { name: 'Muscles', tone: 2 }, { name: 'Eyes', tone: 3 }, { name: 'Hand', tone: 'ink' }],
          sentence: 'A machine that sees, decides and moves things in the real world.', from: ['ifr-industrial', 'ifr-service'],
        },
        { kind: 'ways' },
      ],
    },
    'what-they-sell': {
      tile: 'Mostly factory arms',
      credit: 'IFR, World Robotics 2026',
      notes: ['Only factory robots are a full count.', 'The rest is what a sample of makers reported, so no shares are shown.', 'Home robots and robot cars are left out.'],
      blocks: [
        {
          kind: 'card', label: 'Robots sold in 2025', figure: '86 to 1', note: 'Factory robots for every humanoid', from: ['ifr-summary', 'ifr-slides'],
          chart: { kind: 'crowd', many: { name: 'Factory arms', count: 86, slot: 1 }, few: { name: 'Humanoids', count: 1, slot: 2 }, each: 'One square is 7,000 robots.' },
        },
        {
          kind: 'rows', rows: [
            { title: 'Factory arms', second: 'Dangerous, repeated jobs', icon: 'factory', slot: 1, value: '603,307', from: ['ifr-summary', 'osha'] },
            { title: 'Moving goods', second: 'Heavy lifting', icon: 'truck', slot: 3, squares: 17, value: '117,488', from: ['ifr-slides', 'amazon-robots'] },
            // 55,941 guiding guests, 44,644 cleaning and 17,141 farming.
            { title: 'Guiding, cleaning', second: 'Farming too', icon: 'spark', slot: 4, squares: 17, value: '117,726', from: ['ifr-slides'] },
            { title: 'Medical', second: 'Over half are for surgery', icon: 'medical', slot: 7, squares: 2, value: '15,300', from: ['ifr-slides', 'ifr-surgical'] },
            { title: 'Humanoids', second: 'Jobs built for people', icon: 'robot', slot: 2, squares: 1, value: 'About 7,000', from: ['ifr-slides', 'agility-digit'] },
            { title: 'Inspection', second: 'Maintenance too', icon: 'eye', slot: 5, squares: 1, value: '6,467', from: ['ifr-slides'] },
          ],
        },
        { kind: 'notice', tone: 'caution', title: 'Most humanoids are still trials', second: 'IFR says ordinary robots suit factories better today.', from: ['ifr-summary'] },
      ],
    },
    'market-now': {
      tile: 'US$18.6B, up 11%',
      credit: 'IFR, World Robotics 2026',
      blocks: [
        {
          kind: 'card', label: 'Factory robots, 2025', figure: 'US$18.6B', note: ['Up 11% on 2024.', '603,307 put in, a record.'], from: ['ifr-summary', 'ifr-slides'], foot: 'Robots put in each year.',
          chart: { kind: 'years', unit: 'k', steps: [0, 200, 400, 600], rows: [[2015, 254], [2016, 304], [2017, 400], [2018, 423], [2019, 387], [2020, 390], [2021, 526], [2022, 553], [2023, 541], [2024, 542], [2025, 603]] },
        },
        {
          kind: 'card', title: 'Who buys', from: ['ifr-summary', 'ifr-slides'],
          chart: { kind: 'split', parts: [
            { name: 'Electronics', share: 24, icon: 'chip', slot: 1 }, { name: 'Cars', share: 23, icon: 'car', slot: 2 }, { name: 'Metal, machines', share: 18, icon: 'cog', slot: 3 }, { name: 'Others', share: 20, icon: 'plus', slot: 7 }, { name: 'Not stated', share: 15, icon: 'unknown', slot: 'quiet' },
          ] },
        },
        { kind: 'notice', tone: 'info', title: 'China bought 59 of every 100', from: ['ifr-summary'] },
      ],
    },
    'where-it-could-go': {
      tile: 'Guesses 40 times apart',
      credit: 'IFR, each firm, news',
      blocks: [
        {
          kind: 'card', label: 'Humanoids sold in 2035', figure: '40 times apart', note: 'Highest against lowest', from: ['berger', 'bofa', 'goldman-2035', 'interact', 'ifr-slides'], foot: ['10M is Bank of America, and Roland Berger\u2019s middle case.', '30M is its best case.'],
          chart: {
            kind: 'guesses', years: [2025, 2046], at: 2035, top: 30, unit: 'M', sold: [[2025, 0.007]], ahead: [],
            guesses: [{ name: 'Roland Berger', short: 'Berger', value: 30 }, { name: 'Two firms', value: 10 }, { name: 'Goldman Sachs', short: 'Goldman', value: 6.5 }, { name: 'Interact', value: 0.7 }],
          },
        },
        {
          kind: 'spans', from: ['morgan-2030', 'goldman-2035', 'bofa', 'berger', 'interact', 'ubs-2050'], spans: [
            { label: '5 years', value: '0.7 to 3M', note: '4 firms', found: true }, { label: '10 years', value: '0.7 to 30M', note: '4 firms', found: true }, { label: '20 years', value: 'No line', note: '2 firms', found: false },
          ],
        },
        { kind: 'notice', tone: 'info', title: 'Factory robots: 806,000 in 2029', second: ["IFR's forecast.", 'It was 603,307 in 2025.'], from: ['ifr-million'] },
        {
          kind: 'rows', title: 'Past guesses', group: 'learn', rows: [
            { title: '700,000 in 2025', second: 'IFR in 2022, and it was 603,307', icon: 'page', tag: { label: 'Too high', kind: 'bad' }, from: ['ifr-2022', 'ifr-summary'] },
            { title: '575,000 in 2025', second: 'IFR in 2025, and it was 603,307', icon: 'page', tag: { label: 'Too low', kind: 'bad' }, from: ['ifr-2025', 'ifr-summary'] },
            { title: '583,520 in 2022', second: 'IFR in 2019, and it was 552,946', icon: 'page', tag: { label: 'Too high', kind: 'bad' }, from: ['ifr-2019', 'ifr-summary'] },
          ],
        },
      ],
    },
    'where-the-money-is': {
      tile: 'Surgical robots keep $29',
      credit: 'Company reports',
      notes: ['Each dot is a company, best one named.', 'Hollow: the whole company, not only robots.', 'Losses are not to scale.', 'Years end at different times.'],
      blocks: [
        { kind: 'card', label: 'Kept from each $100 of sales', figure: '$29', note: ['Surgical robots, at Intuitive.', 'Chip and sensor firms keep more, mostly from other work.'], from: ['intuitive-accounts', 'nvidia-accounts', 'keyence-accounts'] },
        {
          kind: 'spread', title: 'Latest year, step by step', reach: 60, losses: 'edge', rows: [
            { name: 'Chips', icon: 'chip', dots: [{ company: 'Nvidia', kept: 60, whole: true, from: ['nvidia-accounts'] }] },
            { name: 'Sensors', icon: 'eye', dots: [{ company: 'Keyence', kept: 51, whole: true, from: ['keyence-accounts'] }, { company: 'Cognex', kept: 16, whole: true, from: ['cognex-accounts'] }, { company: 'Hesai', kept: 6, whole: true, from: ['hesai-accounts'] }] },
            { name: 'Gears', icon: 'cog', dots: [{ company: 'Nabtesco', kept: 7, from: ['nabtesco-accounts'] }, { company: 'Harmonic Drive', kept: 4, from: ['harmonic-accounts'] }] },
            { name: 'Factory arms', icon: 'factory', dots: [
              { company: 'Fanuc', kept: 21, whole: true, from: ['fanuc-accounts'] }, { company: 'ABB Robotics', kept: 13, from: ['abb-accounts'] }, { company: 'Yaskawa', kept: 8, from: ['yaskawa-accounts'] }, { company: 'KUKA', kept: 1.5, whole: true, text: '$1.50', from: ['kuka-accounts'] },
              { company: 'Teradyne Robotics', kept: -32, from: ['teradyne-accounts'] }, { company: 'Doosan Robotics', kept: -180, from: ['doosan-accounts'] },
            ] },
            { name: 'Warehouse', icon: 'truck', dots: [{ company: 'AutoStore', kept: 26, from: ['autostore-accounts'] }, { company: 'Daifuku', kept: 15, whole: true, from: ['daifuku-accounts'] }, { company: 'Symbotic', kept: 4, from: ['symbotic-accounts'] }] },
            { name: 'Surgical', icon: 'medical', slot: 6, dots: [{ company: 'Intuitive', kept: 29, from: ['intuitive-accounts'] }] },
            { name: 'Humanoids', icon: 'robot', dots: [{ company: 'Unitree', kept: 22, from: ['unitree-accounts'] }, { company: 'UBTech', kept: -39, from: ['ubtech-accounts'] }] },
            // Aurora's loss is worked out from rounded sales, so its own two figures are said instead. Only its sign is drawn.
            { name: 'Robot cars', icon: 'car', dots: [{ company: 'Pony AI', kept: -290, from: ['pony-accounts'] }, { company: 'Aurora', kept: -30033, text: 'lost US$901M on sales of US$3M', from: ['aurora-accounts'] }] },
            { name: 'Installing', icon: 'people', dots: [{ company: 'Hirata', kept: 9, whole: true, from: ['hirata-accounts'] }, { company: 'ATS', kept: 7, whole: true, from: ['ats-accounts'] }] },
          ],
        },
      ],
    },
    companies: {
      credit: 'Company reports',
      blocks: [
        {
          kind: 'companies', title: 'Share of sales from robots', more: true, companies: [
            { name: 'Fanuc', what: 'Factory arms, controls', share: 44, from: ['fanuc-accounts'] },
            { symbol: 'TER', name: 'Teradyne', what: 'Chip testers, some arms', share: 10, from: ['teradyne-accounts'] },
            { symbol: 'NVDA', name: 'Nvidia', what: 'Cars and robots together: 1 in 100', share: null, from: ['nvidia-accounts'] },
          ],
        },
      ],
      all: {
        label: 'All {n} companies', blocks: [{
          kind: 'app-list', reasons: {
            TER: { why: 'Chip testers, and arms that work beside people', from: ['teradyne-accounts'] },
            HSAI: { why: 'Laser sensors for cars and robots', from: ['hesai-accounts'] },
            SERV: { why: 'Robots that deliver food along footpaths', from: ['serve'] },
            SYM: { why: 'Warehouse robots', from: ['symbotic-accounts'] },
            ISRG: { why: 'Surgical robots', from: ['intuitive-accounts'] },
            PRCT: { why: 'A robot for prostate surgery', from: ['procept'] },
            // Its page speaks of factory automation and never of robots, so neither does this.
            RRX: { why: 'Motors and controls for automated factories', from: ['regal'] },
            AMBA: { why: 'Vision chips for cameras and robots', from: ['ambarella'] },
            AMPX: { why: 'Batteries, with robots among their uses', from: ['amprius'] },
          },
        }],
      },
    },
    'who-runs-them': {
      tile: '16 people named',
      credit: 'Company sites and reports, news',
      notes: ['Initials only.', 'No photos are shown.'],
      blocks: [
        { kind: 'people', people: [PEOPLE[0], PEOPLE[1], PEOPLE[2], PEOPLE[3], PEOPLE[4]], more: true },
      ],
      all: { label: 'All 15 companies', blocks: [{ kind: 'people', people: PEOPLE }], note: ['Tesla: not read.', 'The page that names its chief does not let us read it.'] },
    },
    funds: {
      tile: '3 on the ASX',
      credit: 'Fund pages',
      notes: ['Cost: a year, for each $1,000.'],
      blocks: [
        { kind: 'funds', funds: [FUNDS[0], FUNDS[1], FUNDS[2], FUNDS[3]] },
        {
          kind: 'card', title: 'Biggest in RBTZ', more: true, from: ['rbtz'],
          chart: { kind: 'bars', rows: [
            { name: 'Intuitive Surgical', value: 10.5, text: '10.5%', slot: 1 }, { name: 'Fanuc', value: 9.3, text: '9.3%', slot: 2 }, { name: 'Keyence', value: 8.6, text: '8.6%', slot: 3 }, { name: 'ABB', value: 7.6, text: '7.6%', slot: 4 }, { name: 'Nvidia', value: 5.6, text: '5.6%', slot: 5 },
          ] },
        },
        { kind: 'notice', tone: 'caution', title: 'HMND is tiny and new', second: ['It holds A$6.6 million.', 'It started in March 2026.'], from: ['hmnd'] },
      ],
      all: {
        label: 'All 11 funds', blocks: [
          { kind: 'funds', funds: FUNDS },
          { kind: 'notice', tone: 'caution', title: 'A name can mislead', second: ['ARKQ leans to Tesla, space and defence.', "ROBT's ten largest are mostly AI, security and software."], from: ['arkq', 'robt'] },
        ],
        note: ['Cost: a year, for each $1,000.', 'This may not be every robot fund.', 'New ones opened all year.'],
      },
    },
    'money-going-in': {
      tile: 'Biggest: US$16B',
      credit: 'Company releases, news',
      notes: ['US dollars, $1 billion or more.', 'No total is shown, because none could be checked.'],
      blocks: [
        {
          kind: 'card', label: 'Biggest since January 2025', figure: 'US$16B', note: 'Waymo, robot cars, February 2026', from: ['waymo-round', 'wayve', 'figure', 'skild', 'neura', 'physical', 'abb-deal'],
          chart: { kind: 'timeline', from: '2025-01', to: '2026-12', marks: ['2025-01', '2026-01', '2026-12'], lanes: [
            { name: 'Robot cars', slot: 4, items: [{ at: '2026-02', value: 16, text: '$16B', name: 'Waymo', words: 'left' }, { at: '2026-02', value: 1.2, text: '$1.2B', name: 'Wayve', words: 'left' }] },
            { name: 'Robot makers', slot: 7, items: [
              { at: '2025-09', value: 1, text: 'Over $1B', name: 'Figure', words: 'under' }, { at: '2026-01', value: 1.4, text: '$1.4B', name: 'Skild', words: 'over' }, { at: '2026-06', value: 1.4, text: 'Up to $1.4B', name: 'Neura', words: 'under' }, { at: '2026-12', value: 1.5, text: '$1.5B', name: 'Physical Intelligence', words: 'over' },
            ] },
            { name: 'Buying in', slot: 1, items: [{ at: '2025-10', value: 5.375, text: '$5.4B', name: 'SoftBank for ABB robots, not finished', words: 'right', finished: false }] },
          ] },
        },
        { kind: 'notice', tone: 'caution', title: 'China blocked its part of the ABB sale', second: 'Not settled at November 2026.', from: ['abb-deal', 'softbank-deal'] },
        { kind: 'rows', title: 'Governments', group: 'learn', rows: GOVERNMENTS, more: true },
      ],
      all: {
        label: 'Every deal and plan', note: ['US dollars, unless another is named.', 'Money raised, money spent and plans are not one total.'], blocks: [
          {
            kind: 'rows', title: 'Money raised', rows: [
              { title: 'Physical Intelligence', second: 'Robot software, December 2026', icon: 'spark', value: '$1.5B', from: ['physical'] },
              { title: 'Neura Robotics', second: 'Many kinds of robot, June 2026', icon: 'robot', value: 'Up to $1.4B', from: ['neura'] },
              { title: 'Mind Robotics', second: 'Factory robots, May 2026', icon: 'factory', value: '$400M', from: ['mind'] },
              { title: 'Waymo', second: 'Robot cars, February 2026', icon: 'car', value: '$16B', from: ['waymo-round'] },
              { title: 'Wayve', second: 'Self-driving software, February 2026', icon: 'car', value: '$1.2B', from: ['wayve'] },
              { title: 'Apptronik', second: 'Humanoids, February 2026', icon: 'robot', value: '$520M', from: ['apptronik'] },
              { title: 'Skild AI', second: 'Robot software, January 2026', icon: 'spark', value: '$1.4B', from: ['skild'] },
              { title: 'Figure', second: 'Humanoids, September 2025', icon: 'robot', value: 'Over $1B', from: ['figure'] },
            ],
          },
          {
            kind: 'rows', title: 'Joined a stock market in 2026', rows: [
              { title: 'Unitree', second: 'Shanghai, August', icon: 'up', value: '6.1B yuan', from: ['unitree-listing'] },
              { title: 'Agility Robotics', second: 'New York, November, by a merger', icon: 'up', value: 'Not stated', from: ['agility-listing'] },
            ],
          },
          {
            kind: 'rows', title: 'Companies buying in', rows: [
              { title: 'SoftBank, ABB robots', second: ['China blocked its part.', 'Both say they are still working on it.'], icon: 'clock', value: '$5.4B', tag: { label: 'Not finished', kind: 'caution' }, from: ['abb-deal', 'softbank-deal'] },
              { title: 'Hyundai, Boston Dynamics', second: 'The last tenth', icon: 'link', value: 'Not confirmed', from: ['hyundai'] },
              { title: 'Amazon, Fauna Robotics', second: 'Small humanoids, March 2026', icon: 'link', value: 'Not stated', from: ['fauna'] },
              { title: 'Meta, Assured Robot Intelligence', second: 'Humanoid software, May 2026', icon: 'link', value: 'Not stated', from: ['assured'] },
            ],
          },
          {
            kind: 'rows', title: 'Governments', group: 'learn', rows: [
              ...GOVERNMENTS,
              { title: 'China', second: 'About 1 trillion yuan, for all technology', icon: 'landmark', from: ['china-plan'] },
              { title: 'European Union', second: '\u20ac107 million, robots among other AI', icon: 'landmark', from: ['eu-plan'] },
              { title: 'United States', second: 'Ordered trade talks on imported robots', icon: 'landmark', from: ['us-order'] },
            ],
          },
        ],
      },
    },
    'what-could-go-wrong': {
      tile: 'Growth is slowing',
      credit: 'IFR, company reports, news',
      blocks: [
        {
          kind: 'card', line: 'Wrong if growth stays under 10% and trials never become orders', foot: ['Factory robots, yearly growth.', "Striped: IFR's forecast, worked out."], from: ['ifr-summary', 'ifr-slides'],
          chart: { kind: 'growth', line: 10, rows: [{ name: '2025', pct: 11 }, { name: '2026', pct: 9, forecast: true }, { name: 'To 2029', pct: 7, forecast: true }] },
        },
        {
          kind: 'rows', title: "What's next", rows: [
            { title: "IFR's yearly robot count", second: 'Expected, no day yet', when: { top: 'Sep', bottom: '2027', sure: false }, from: ['site-ifr'] },
            { title: 'ABB sale to SoftBank', second: 'China blocked its part', when: { top: 'No', bottom: 'date', sure: false }, from: ['abb-deal', 'softbank-deal'] },
          ],
        },
        {
          kind: 'rows', title: 'It has happened before', group: 'practice', more: true, rows: [
            { title: 'Orders can drop', second: "Japan's fell 24% in 2023", icon: 'down', from: ['japan-orders'] },
            { title: 'Prices can collapse', second: "Unitree's humanoid, down 72% in two years", icon: 'warning', from: ['unitree-accounts'] },
            { title: 'Too many makers', second: 'China warned of a bubble', icon: 'people', from: ['china-bubble'] },
          ],
        },
      ],
      all: {
        label: 'Sites to follow', credit: 'The sites themselves', note: ['Outside sources.', 'Places to read, not reasons to buy or sell.'], blocks: [{ kind: 'rows', rows: [
          { title: 'IFR', second: "The world's robot counts", url: 'https://ifr.org/ifr-press-releases', from: ['site-ifr'] },
          { title: 'Japan Robot Association', second: 'Orders in Japan, every three months', url: 'https://www.jara.jp/e/data/quarterly.html', from: ['site-jara'] },
          { title: 'A3', second: 'Orders in North America', url: 'https://www.automate.org', from: ['site-a3'] },
          { title: 'IEEE Spectrum', second: 'Careful engineering news', url: 'https://spectrum.ieee.org/topic/robotics/', from: ['site-spectrum'] },
          { title: 'Robotics and Automation News', second: 'Trade news, daily', url: 'https://roboticsandautomationnews.com', from: ['site-ran'] },
          { title: 'Humanoids Daily', second: 'Humanoid news, some of it sponsored', url: 'https://humanoidsdaily.com', from: ['site-humanoids'] },
          { title: 'Robotics Australia Group', second: 'Australian news and policy', url: 'https://www.roboausnet.com.au', from: ['site-rag'] },
          { title: 'Australian Cobotics Centre', second: 'Australian research', url: 'https://www.australiancobotics.org', from: ['site-cobotics'] },
        ] }],
      },
    },
  },
});
