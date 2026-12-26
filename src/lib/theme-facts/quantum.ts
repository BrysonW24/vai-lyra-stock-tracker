import { themeFacts, type FactFund, type FactPerson, type FactRow } from './types';

/**
 * Quantum computing's facts, as gathered and read on 25 December 2026. Copied from QUANTUM-FACTS.md beside
 * the drawing; a figure with no source there is not here.
 *
 * Kept apart on purpose: sales, and the far larger "economic value" users might gain; and the four kinds of
 * qubit, whose counts are never set side by side. A loss here is the loss from the business, not the net loss,
 * which swings with the share price. IQM reports in euros, so it is in no chart of dollars.
 */
const PEOPLE = [
  { name: 'Niccolo de Masi', company: 'IonQ', role: 'Chief, and chairs the board', symbol: 'IONQ', from: ['ionq-people'] },
  { name: 'Subodh Kulkarni', company: 'Rigetti', role: 'Chief since December 2022', symbol: 'RGTI', from: ['rigetti-people'] },
  { name: 'Alan Baratz', company: 'D-Wave', role: 'Chief executive', symbol: 'QBTS', from: ['dwave-people'] },
  { name: 'Rajeeb Hazra', company: 'Quantinuum', role: 'Chief since February 2023', from: ['quantinuum-people'] },
  { name: 'Matthew Kinsella', company: 'Infleqtion', role: 'Chief since April 2024', from: ['infleqtion-people'] },
  { name: 'Michelle Simmons', company: 'Silicon Quantum Computing', role: 'A founder, and chief', from: ['sqc-people'] },
  { name: 'Yuping Huang', company: 'Quantum Computing Inc', role: 'Chief since January 2026', symbol: 'QUBT', from: ['qci-people'] },
  { name: 'Jan Goetz', company: 'IQM', role: 'A founder, and chief', from: ['iqm-people'] },
  { name: 'Wasiq Bokhari', company: 'Pasqal', role: 'Chief executive', from: ['pasqal-people'] },
  { name: 'Victor Peng', company: 'PsiQuantum', role: 'Chief executive', from: ['psiquantum-people'] },
  { name: 'Ben Bloom', company: 'Atom Computing', role: 'A founder, and chief', from: ['atom-people'] },
  { name: 'Andrew Dzurak', company: 'Diraq', role: 'A founder, and chief', from: ['diraq-people'] },
] as const satisfies readonly FactPerson<string>[];

/** "Mainly quantum" is Lyra's own sum of the ten listed companies in each fund's holdings file. */
const FUNDS = [
  {
    code: 'QNTM', exchange: 'ASX', name: 'VanEck Quantum', costPct: 0.65, companies: 63, size: 'A$5.4M', holdingsOn: '24 Dec', mainly: { name: 'Mainly quantum', pct: 17 }, from: ['qntm', 'qntm-holdings'],
    largest: [{ name: 'Quantinuum', pct: 3.3 }, { name: 'Infleqtion', pct: 2.9 }, { name: 'IonQ', pct: 2.8 }, { name: 'Rigetti', pct: 2.8 }, { name: 'Quantum Computing Inc', pct: 2.7 }],
  },
  {
    code: 'QTUM', exchange: 'US', name: 'Defiance Quantum', costPct: 0.4, companies: 91, size: 'US$4.6B', holdingsOn: '24 Dec', mainly: { name: 'Mainly quantum', pct: 12 }, from: ['qtum', 'qtum-holdings'],
    largest: [{ name: 'IQM', pct: 1.7 }, { name: 'Lattice', pct: 1.5 }, { name: 'Xanadu', pct: 1.5 }, { name: 'Broadcom', pct: 1.4 }, { name: 'CoreWeave', pct: 1.3 }],
  },
  {
    code: 'QTUP', exchange: 'US', name: 'Defiance Pure Quantum', costPct: 0.77, companies: 9, size: 'US$28.4M', holdingsOn: '24 Dec', mainly: { name: 'Mainly quantum', pct: 95 }, from: ['qtup', 'qtup-holdings'],
    largest: [{ name: 'Quantinuum', pct: 22.4 }, { name: 'IQM', pct: 12 }, { name: 'IonQ', pct: 11.6 }, { name: 'Rigetti', pct: 11.2 }, { name: 'D-Wave', pct: 9.1 }],
  },
  {
    code: 'QC', exchange: 'US', name: 'Roundhill Quantum Computing', costPct: 0.65, companies: 21, size: 'US$1.1M', holdingsOn: '24 Dec', mainly: { name: 'Mainly quantum', pct: 70 }, from: ['qc', 'qc-facts'],
    largest: [{ name: 'Quantinuum', pct: 25.1 }, { name: 'IonQ', pct: 20.9 }, { name: 'IBM', pct: 8.2 }, { name: 'QuantumCTek', pct: 8 }, { name: 'Rigetti', pct: 5.3 }],
  },
] as const satisfies readonly FactFund<string>[];

const DEALS = [
  { title: 'SkyWater, a chip factory', second: 'By IonQ, July 2026', value: 'US$1.8B', tag: { label: 'Finished', kind: 'good' }, from: ['skywater-done'] },
  { title: 'Oxford Ionics, UK maker', second: 'By IonQ, September 2025', value: 'US$1.59B', tag: { label: 'Finished', kind: 'good' }, from: ['ionq-report'] },
  { title: 'Capella Space, satellites', second: 'By IonQ, July 2025', value: 'US$425M', tag: { label: 'Finished', kind: 'good' }, from: ['ionq-report'] },
  { title: 'Lightsynq, quantum links', second: 'By IonQ, May 2025', value: 'US$306M', tag: { label: 'Finished', kind: 'good' }, from: ['ionq-report'] },
  { title: 'Vector Atomic, clocks', second: 'By IonQ, October 2025, in shares', value: 'US$182M', tag: { label: 'Finished', kind: 'good' }, from: ['ionq-report'] },
  { title: 'Most of ID Quantique', second: 'By IonQ, April 2025', value: 'US$116M', tag: { label: 'Finished', kind: 'good' }, from: ['ionq-report'] },
  { title: 'Quantum Circuits', second: ['By D-Wave, January 2026.', 'Price not confirmed'], tag: { label: 'Finished', kind: 'good' }, from: ['circuits-done'] },
] as const satisfies readonly FactRow<string>[];

const NO_DATE = 'no date on the page';
const YEAR_2025 = 'year to 31 December 2025';

export const quantum = themeFacts({
  slug: 'quantum-computing',
  icon: 'atom',
  checked: '2026-12-25',
  sources: {
    'nist-what': { name: 'NIST', url: 'https://www.nist.gov/quantum-information-science/quantum-computing-explained', dated: '22 December 2026' },
    'quantinuum-helios': { name: 'Quantinuum, on its machine', url: 'https://www.quantinuum.com/press-releases/quantinuum-announces-commercial-launch-of-new-helios-quantum-computer-that-offers-unprecedented-accuracy-to-enable-generative-quantum-ai-genqai', dated: '5 November 2025' },
    'ionq-score': { name: 'IonQ, on its own score', url: 'https://ionq.com/blog/ionq-hits-aq-64-milestone-ahead-of-schedule-and-sets-its-sights-even-higher', dated: '13 October 2025' },
    'dwave-machine': { name: 'The Quantum Insider, on D-Wave', url: 'https://thequantuminsider.com/2025/05/20/d-wave-announces-general-availability-of-advantage2-quantum-computer/', dated: '20 May 2025', how: 'news report' },
    'braket': { name: 'Amazon Braket', url: 'https://aws.amazon.com/braket/quantum-computers/', dated: NO_DATE },
    'mckinsey-news': { name: 'McKinsey', url: 'https://www.consulting.us/news/13514/quantum-computing-reaches-commercial-turning-point-mckinsey-report-finds', dated: '10 June 2026', how: 'news report' },
    'darpa': { name: "DARPA's quantum test", url: 'https://www.darpa.mil/research/programs/quantum-benchmarking-initiative', dated: 'October 2026' },
    'rigetti-machine': { name: 'The Quantum Insider, on Rigetti', url: 'https://thequantuminsider.com/2026/04/08/rigetti-108-qubit-system-availability/', dated: '8 April 2026', how: 'news report' },
    'quera-machine': { name: 'QuEra, on its machine', url: 'https://www.quera.com/aquila', dated: NO_DATE },
    'xanadu-machine': { name: 'Xanadu, on its machine', url: 'https://www.xanadu.ai/products/aurora/', dated: NO_DATE },
    'microsoft-chip': { name: 'Microsoft, on its chip', url: 'https://azure.microsoft.com/en-us/blog/quantum/2025/02/19/microsoft-unveils-majorana-1-the-worlds-first-quantum-processor-powered-by-topological-qubits/', dated: '19 February 2025' },
    'microsoft-critique': { name: 'University of St Andrews, on Microsoft', url: 'https://news.st-andrews.ac.uk/archive/critique-published-by-nature-challenges-microsofts-quantum-computing-claims', dated: 'June 2026' },
    'qedc': { name: 'QED-C, the US industry group', url: 'https://quantumconsortium.org/mp-files/2026-market-forecast-quantum-computing.pdf/', dated: 'April 2026' },
    'wsts': { name: 'World chip sales, WSTS', url: 'https://www.wsts.org/esraCMS/extension/media/f/WST/7923/WSTS-Historical-Billings-Report-Oct_2026.xlsx', dated: 'to October 2026' },
    'mckinsey-2035': { name: 'McKinsey, 2035', url: 'https://postquantum.com/industry-news/mckinsey-quantum-monitor-2026/', dated: '2026', how: 'second-hand' },
    'ibm-2020': { name: 'IBM, its plan', url: 'https://www.ibm.com/quantum/blog/ibm-quantum-roadmap', dated: 'September 2020' },
    'ibm-2023': { name: 'IBM, on the bigger chip', url: 'https://www.ibm.com/quantum/blog/quantum-roadmap-2033', dated: 'December 2023' },
    'dwave-2022': { name: 'The Quantum Insider, on D-Wave', url: 'https://thequantuminsider.com/2022/06/16/d-wave-delivers-prototype-of-next-generation-advantage2-annealing-quantum-computer/', dated: '16 June 2022', how: 'news report' },
    'rigetti-2025': { name: 'Constellation Research, on Rigetti', url: 'https://www.constellationr.com/insights/news/rigetti-computing-ceo-quantum-advantage-4-years-away', dated: 'August 2025', how: 'news report' },
    'ionq-2020': { name: 'VentureBeat, on IonQ', url: 'https://venturebeat.com/business/ionq-roadmap-quantum-machine-learning-2023-broad-quantum-advantage-2025/', dated: 'December 2020', how: 'news report' },
    'ibm-2025': { name: 'IBM, its newer plan', url: 'https://www.ibm.com/quantum/blog/large-scale-ftqc', dated: 'June 2025' },
    'ibm-lead': { name: 'IBM, on its claim', url: 'https://www.ibm.com/quantum/blog/quantum-advantage', dated: '30 July 2026' },
    'psiquantum-late': { name: 'Forbes Australia, on PsiQuantum', url: 'https://www.forbes.com.au/news/innovation/psiquantums-stalled-quantum-plant-to-break-ground-after-location-switch/', dated: 'May 2026', how: 'news report' },
    'idc-2021': { name: 'IDC, its first forecast', url: 'https://www.helpnetsecurity.com/2021/12/06/quantum-computing-market-2027/', dated: '6 December 2021', how: 'news report' },
    'idc-2023': { name: 'IDC, its later forecast', url: 'https://iconnect007.com/article/137469/idc-forecasts-worldwide-quantum-computing-market-to-grow-to-76-billion-in-2027/137472/ein', dated: 'August 2023', how: 'reprinted' },
    'ionq-accounts': { name: 'IonQ accounts', url: 'https://investors.ionq.com/news/news-details/2026/IonQ-Announces-Fourth-Quarter-and-Full-Year-2025-Financial-Results/', dated: YEAR_2025 },
    'ionq-newest': { name: 'IonQ accounts, newest', url: 'https://investors.ionq.com/news/news-details/2026/IonQ-Announces-Record-3Q26-Revenues-and-Raises-FY2026-Guidance-to-505---515-Million-as-Backlog-Grows-to-1-2-Billion/', dated: 'to 30 September 2026' },
    'ionq-report': { name: 'IonQ, annual report', url: 'https://s28.q4cdn.com/828571518/files/doc_financials/2025/ar/IONQ-2025-Annual-Report.pdf', dated: YEAR_2025 },
    'infleqtion-accounts': { name: 'Infleqtion accounts', url: 'https://ir.infleqtion.com/sec-filings/all-sec-filings/content/0001193125-26-134690/d104197dex992.htm', dated: YEAR_2025 },
    'dwave-accounts': { name: 'D-Wave accounts', url: 'https://www.financialcontent.com/article/bizwire-2026-2-26-d-wave-reports-fourth-quarter-and-year-end-2025-results', dated: YEAR_2025, how: 'reprinted' },
    'dwave-newest': { name: 'D-Wave accounts, newest', url: 'https://finviz.com/news/419893/d-wave-reports-third-quarter-2026-results', dated: 'to 30 September 2026', how: 'reprinted' },
    'rigetti-accounts': { name: 'Rigetti accounts', url: 'https://finviz.com/news/330039/rigetti-computing-reports-fourth-quarter-and-full-year-2025-financial-results', dated: YEAR_2025, how: 'reprinted' },
    'rigetti-newest': { name: 'Rigetti accounts, newest', url: 'https://finviz.com/news/420518/rigetti-computing-reports-third-quarter-2026-financial-results', dated: 'to 30 September 2026', how: 'reprinted' },
    'rigetti-report': { name: 'Rigetti, annual report', url: 'https://materials.proxyvote.com/Approved/76655K/20260415/AR_632150.PDF', dated: YEAR_2025 },
    'xanadu-accounts': { name: 'Xanadu accounts', url: 'https://finviz.com/news/343699/xanadu-announces-fourth-quarter-and-full-year-2025-results', dated: YEAR_2025, how: 'reprinted' },
    'qci-accounts': { name: 'Quantum Computing Inc accounts', url: 'https://www.prnewswire.com/news-releases/quantum-computing-inc-reports-fourth-quarter-and-year-end-2025-financial-results-302701530.html', dated: YEAR_2025 },
    'qci-newest': { name: 'Quantum Computing Inc accounts, newest', url: 'https://finviz.com/news/419419/quantum-computing-inc-reports-third-quarter-2026-financial-results', dated: 'to 30 September 2026', how: 'reprinted' },
    'quantinuum-newest': { name: 'Quantinuum accounts, newest', url: 'https://www.prnewswire.com/news-releases/quantinuum-reports-third-quarter-2026-results-and-raises-full-year-revenue-outlook-302931318.html', dated: 'to 30 September 2026' },
    'iqm-newest': { name: 'IQM results', url: 'https://quantumcomputingreport.com/iqm-quantum-computers-reports-q3-2026-results-backlog-expands-to-e102-5m-q3-revenue-up-51-and-fy-2026-guidance-reaffirmed/', dated: 'to 30 September 2026', how: 'news report' },
    'horizon-newest': { name: 'Horizon Quantum results', url: 'https://finviz.com/news/419892/horizon-quantum-announces-third-quarter-2026-financial-results', dated: 'to 30 September 2026', how: 'reprinted' },
    'pasqal-listed': { name: 'The Quantum Insider, on Pasqal', url: 'https://thequantuminsider.com/2026/08/28/pasqal-completes-spac-merger-with-360-million-in-cash/', dated: '28 August 2026', how: 'reprinted' },
    'quantinuum-listed': { name: 'Quantinuum, on listing', url: 'https://www.quantinuum.com/press-releases/quantinuum-announces-closing-of-upsized-initial-public-offering', dated: 'June 2026' },
    'iqm-listed': { name: 'The Quantum Insider, on IQM', url: 'https://thequantuminsider.com/2026/07/01/iqm-completes-raaq-business-combination/', dated: '1 July 2026', how: 'reprinted' },
    'ibm-contracts': { name: 'IBM, on its contracts', url: 'https://newsroom.ibm.com/2026-06-02-ibm-commits-more-than-10-billion-to-quantum-computing,-funding-its-roadmap-from-todays-leading-systems-to-the-worlds-first-fault-tolerant-quantum-computers', dated: '2 June 2026' },
    'alphabet-accounts': { name: 'Alphabet, results call', url: 'https://abc.xyz/investor/events/event-details/2026/2025-Q4-Earnings-Call-2026-Dr_C033hS6/default.aspx', dated: YEAR_2025 },
    'microsoft-accounts': { name: 'Microsoft, annual report', url: 'https://www.microsoft.com/investor/reports/ar26/index.html', dated: 'year to 30 June 2026' },
    'nvidia-accounts': { name: 'Nvidia accounts', url: 'https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-fourth-quarter-and-fiscal-2026', dated: 'year to January 2026' },
    'amazon-accounts': { name: 'Amazon accounts', url: 'https://ir.aboutamazon.com/news-release/news-release-details/2026/Amazon-com-Announces-Fourth-Quarter-Results/', dated: YEAR_2025 },
    'honeywell-votes': { name: 'The Quantum Insider, on Honeywell', url: 'https://thequantuminsider.com/2026/06/04/quantinuum-to-debut-on-nasdaq-after-raising-1-68-billion-in-ipo/', dated: '4 June 2026', how: 'news report' },
    'coherent-ion': { name: 'Coherent, on a university machine', url: 'https://www.coherent.com/news/success-stories/duke-university', dated: '21 August 2025' },
    'coherent-quantum': { name: 'Coherent, on quantum', url: 'https://www.coherent.com/communications/telecom/quantum', dated: NO_DATE },
    'bruker-qubits': { name: 'Bruker, on its lab instrument', url: 'https://www.bruker.com/en/products-and-solutions/mr/epr-instruments/compact-q-deer-spectrometer.html', dated: 'lists a talk of 10 February 2026' },
    'linde-cooling': { name: 'Linde, on PsiQuantum', url: 'https://www.linde-engineering.com/news-and-events/press-releases/2025/linde-engineering-to-deliver-large-cryogenic-plant-to-psiquantum-in-australia', dated: '8 May 2025' },
    'archer': { name: 'Archer Materials, annual report', url: 'https://announcements.asx.com.au/asxpdf/20260827/pdf/0739vh5h4tfblp.pdf', dated: '27 August 2026' },
    'psiquantum': { name: 'PsiQuantum', url: 'https://www.psiquantum.com/', dated: NO_DATE },
    'atom-people': { name: 'Atom Computing, its leaders', url: 'https://atom-computing.com/about/', dated: NO_DATE },
    'quera': { name: 'QuEra', url: 'https://www.quera.com/about', dated: NO_DATE },
    'origin': { name: 'Origin Quantum', url: 'https://originqc.com.cn/en/about.html', dated: NO_DATE },
    'diraq-people': { name: 'Diraq, its leaders', url: 'https://www.diraq.com/about', dated: NO_DATE },
    'sqc-people': { name: 'Silicon Quantum Computing, its leaders', url: 'https://sqc.com.au/about', dated: NO_DATE },
    'qctrl': { name: 'Q-CTRL', url: 'https://q-ctrl.com/about', dated: NO_DATE },
    'ionq-people': { name: 'IonQ, its leaders', url: 'https://www.ionq.com/company', dated: NO_DATE },
    'rigetti-people': { name: 'Rigetti, its leaders', url: 'https://www.rigetti.com/about-rigetti-computing', dated: NO_DATE },
    'dwave-people': { name: 'D-Wave, its leaders', url: 'https://www.dwavequantum.com/company/leadership/', dated: NO_DATE },
    'qci-people': { name: 'Quantum Computing Inc, on its chief', url: 'https://quantumcomputinginc.com/news/press-releases/2025/quantum-computing-inc.-confirms-dr.-yuping-huang-as-chief-executive-officer-to-lead-global-growth', dated: '2025' },
    'infleqtion-people': { name: 'Infleqtion, its leaders', url: 'https://www.infleqtion.com/about', dated: NO_DATE },
    'quantinuum-people': { name: 'The Quantum Insider, on Quantinuum', url: 'https://thequantuminsider.com/2023/02/14/quantinuum-names-rajeeb-raj-hazra-chief-executive-officer/', dated: '14 February 2023', how: 'news report' },
    'iqm-people': { name: 'IQM, its leaders', url: 'https://iqm.tech/company/leadership/', dated: NO_DATE },
    'pasqal-people': { name: 'Pasqal, its leaders', url: 'https://www.pasqal.com/about-us/leadership/wasiq-bokhari/', dated: NO_DATE },
    'psiquantum-people': { name: 'PsiQuantum, its leaders', url: 'https://www.psiquantum.com/about', dated: NO_DATE },
    'qntm': { name: 'VanEck, QNTM', url: 'https://www.vaneck.com.au/library/vaneck-etfs/qntm-fact-sheet.pdf', dated: 'November 2026' },
    'qntm-holdings': { name: 'VanEck, what QNTM holds', url: 'https://www.vaneck.com.au/etf/equity/qntm/downloads/holdings/', dated: '24 December 2026' },
    'qtum': { name: 'Defiance, QTUM', url: 'https://www.defianceetfs.com/qtum/', dated: '23 December 2026' },
    'qtum-holdings': { name: 'Defiance, what QTUM holds', url: 'https://www.defianceetfs.com/qtum-full-holdings/', dated: '24 December 2026' },
    'qtup': { name: 'Defiance, QTUP', url: 'https://www.defianceetfs.com/qtup/', dated: '23 December 2026' },
    'qtup-holdings': { name: 'Defiance, what QTUP holds', url: 'https://www.defianceetfs.com/qtup-full-holdings/', dated: '24 December 2026' },
    'qc': { name: 'Roundhill, QC', url: 'https://www.roundhillinvestments.com/etf/qc/', dated: '24 December 2026' },
    'qc-facts': { name: 'Roundhill, QC fact sheet', url: 'https://www.roundhillinvestments.com/assets/pdfs/QC_Factsheet.pdf', dated: 'December 2026' },
    'skywater-done': { name: 'The Quantum Insider, on SkyWater', url: 'https://thequantuminsider.com/2026/07/31/ionq-completes-skywater-acquisition-quantum-manufacturing/', dated: '31 July 2026', how: 'news report' },
    'circuits-done': { name: 'The Quantum Insider, on Quantum Circuits', url: 'https://thequantuminsider.com/2026/01/20/d-wave-acquires-quantum-circuits/', dated: '20 January 2026', how: 'news report' },
    'psiquantum-round': { name: 'The Next Web, on PsiQuantum', url: 'https://thenextweb.com/news/psiquantum-aupsiquantum-australia-groundbreaking-quantum-computerstralia-groundbreaking-quantum-computer', dated: 'round of September 2025', how: 'news report' },
    'quantinuum-round': { name: 'Honeywell, on Quantinuum', url: 'https://www.honeywell.com/us/en/news/press-releases/2025/09/honeywell-announces-600-million-capital-raise-for-quantinuum-at-10b-pre-money-equity-valuation-to-advance-quantum-computing-at-scale', dated: 'September 2025' },
    'atom-round': { name: 'The Quantum Insider, on Atom Computing', url: 'https://thequantuminsider.com/2026/12/08/atom-computing-raises-355-million-series-d-5-9-billion-valuation/', dated: '8 December 2026', how: 'reprinted' },
    'iqm-round': { name: 'The Quantum Insider, on IQM', url: 'https://thequantuminsider.com/2025/09/03/iqm-quantum-computers-raises-over-300-million-in-series-b-funding-round-led-by-u-s-investor-ten-eleven-ventures-with-strong-support-from-tesi/', dated: '3 September 2025', how: 'reprinted' },
    'quera-round': { name: 'QuEra, on its round', url: 'https://www.quera.com/press-releases/quera-computing-completes-230m-financing-to-accelerate-development-of-large-scale-fault-tolerant-quantum-computers', dated: 'February 2025' },
    'us-letters': { name: 'US government, letters of intent', url: 'https://www.nist.gov/system/files/documents/2026/05/21/Quantum%20CHIPS%20Press%20Release-2026-05-21-Updated_Final.pdf', dated: '21 May 2026' },
    'us-final': { name: 'US government, a final award', url: 'https://www.nist.gov/news-events/news/2026/09/department-commerce-announces-finalization-chips-rd-award-quantinuum', dated: 'September 2026' },
    'us-energy': { name: 'US Department of Energy', url: 'https://www.energy.gov/articles/energy-department-announces-625-million-advance-next-phase-national-quantum-information', dated: NO_DATE },
    'uk-pledge': { name: 'The Quantum Insider, on the UK', url: 'https://thequantuminsider.com/2026/03/17/uk-pledges-2-billion-for-quantum-innovation/', dated: '17 March 2026', how: 'news report' },
    'eu-act': { name: 'European Commission', url: 'https://digital-strategy.ec.europa.eu/en/news/commission-proposes-quantum-act-and-new-sovereign-tech-equity-fund-strengthen-europes-industrial', dated: '25 November 2026' },
    'australia-money': { name: 'The Quantum Insider, on Australia', url: 'https://thequantuminsider.com/2024/04/29/psiquantum-receives-940-million-aud-from-australian-government/', dated: '29 April 2024', how: 'news report' },
    'reply-one': { name: 'First reply to D-Wave', url: 'https://arxiv.org/abs/2503.05693', dated: 'March 2025' },
    'reply-two': { name: 'Second reply to D-Wave', url: 'https://arxiv.org/abs/2503.08247', dated: 'March 2025' },
    'fall-2022': { name: 'The Quantum Insider, on the 2022 to 2024 fall', url: 'https://thequantuminsider.com/2024/10/07/quantum-computing-giants-d-wave-and-rigetti-once-again-face-delisting-over-low-stock-prices/', dated: '7 October 2024', how: 'news report' },
    'fall-day': { name: 'The Star, on 8 January 2025', url: 'https://www.thestar.com.my/tech/tech-news/2025/01/08/quantum-computing-stocks-take-a-hit-as-nvidia-ceo-predicts-long-road-ahead', dated: '8 January 2025', how: 'news report' },
    'fall-13-nov': { name: '24/7 Wall St, to 13 November', url: 'https://247wallst.com/investing/2026/11/13/ionq-falls-8-as-quantum-computing-stocks-slide-rigetti-drops-6-d-wave-declines-4/', dated: '13 November 2026', how: 'news report' },
    'fall-17-nov': { name: '24/7 Wall St, to 17 November', url: 'https://247wallst.com/investing/2026/11/17/rigetti-drops-7-as-quantum-stocks-extend-mondays-selloff-ionq-and-d-wave-fall-6/', dated: '17 November 2026', how: 'news report' },
    'site-nist': { name: 'NIST', url: 'https://www.nist.gov', dated: 'kept up to date' },
    'site-insider': { name: 'The Quantum Insider', url: 'https://thequantuminsider.com', dated: 'kept up to date' },
    'site-report': { name: 'Quantum Computing Report', url: 'https://quantumcomputingreport.com', dated: 'kept up to date' },
    'site-arxiv': { name: 'arXiv', url: 'https://arxiv.org/list/quant-ph/new', dated: 'kept up to date' },
    'site-eu': { name: 'European Commission, digital', url: 'https://digital-strategy.ec.europa.eu', dated: 'kept up to date' },
    'site-sydney': { name: 'Sydney Quantum Academy', url: 'https://sydneyquantum.org', dated: 'kept up to date' },
  },
  parts: {
    'what-it-is': {
      tile: 'A new kind of computer',
      credit: 'NIST, the makers',
      blocks: [
        {
          kind: 'picture', picture: 'bits', keys: [{ name: 'Bit: one or the other', tone: 1 }, { name: 'Qubit: can be a mix', tone: 7 }],
          sentence: ['A new kind of computer.', 'It makes too many mistakes, but may one day solve a few very hard problems.'], from: ['nist-what'],
        },
        {
          kind: 'rows', title: 'What it is not', rows: [
            { title: 'Not a replacement', second: 'They would work together', icon: 'cross', from: ['nist-what'] },
            { title: 'Not magic', second: 'It does not try every answer at once', icon: 'cross', from: ['nist-what'] },
            { title: 'Not ready', second: 'No early test proved truly useful', icon: 'cross', from: ['nist-what'] },
          ],
        },
        {
          kind: 'means', title: 'A maker says “more qubits”', means: 'More of one kind', not: 'Works well, or beats others',
          foot: ["Four kinds: physical, logical, algorithmic, annealing.", "They can't be compared."], from: ['nist-what', 'quantinuum-helios', 'ionq-score', 'dwave-machine'],
        },
        { kind: 'ways' },
      ],
    },
    'what-they-sell': {
      tile: 'Time on a machine',
      credit: 'DARPA, the makers',
      tileCredit: 'Amazon, Quantinuum, McKinsey second-hand',
      notes: ['One maker named for each.', 'Parts and software: little found.'],
      blocks: [
        {
          kind: 'card', label: 'What a buyer gets', figure: 'Time on a machine', note: ['Rented by the task, over the internet.', 'Or a whole machine, or paid research.'],
          chart: { kind: 'drawing', drawing: 'rented-machine' }, from: ['braket', 'quantinuum-helios', 'mckinsey-news'],
        },
        {
          kind: 'rows', title: 'Seven ways to build one', group: 'research', rows: [
            { title: 'Superconducting', second: 'Tiny electrical circuits', icon: 'chip', valueNote: 'Rigetti', from: ['rigetti-machine'] },
            { title: 'Trapped ion', second: 'Charged atoms held in place', icon: 'atom', valueNote: 'Quantinuum', from: ['quantinuum-helios'] },
            { title: 'Neutral atom', second: 'Atoms held by laser light', icon: 'eye', valueNote: 'QuEra', from: ['quera-machine'] },
            { title: 'Annealing', second: 'Settles on a good plan', icon: 'cog', valueNote: 'D-Wave', from: ['dwave-machine'] },
            { title: 'Light', second: 'Uses particles of light', icon: 'bulb', valueNote: 'Xanadu', from: ['xanadu-machine'] },
            { title: 'Topological', second: 'Aims for fewer mistakes', icon: 'link', valueNote: 'Microsoft', tag: { label: 'Disputed', kind: 'bad' }, from: ['microsoft-chip', 'microsoft-critique'] },
            { title: 'Silicon', second: 'Built like ordinary chips', icon: 'factory', valueNote: 'Diraq', from: ['diraq-people'] },
          ],
        },
        { kind: 'notice', tone: 'info', title: 'Nobody knows yet which will win', from: ['darpa'] },
      ],
    },
    'market-now': {
      tile: 'US$1.4B, an estimate',
      credit: 'QED-C, the US industry group',
      blocks: [
        {
          kind: 'card', label: 'Sold in 2025, worldwide', figure: 'US$1.4B', note: ['An estimate.', 'Chip sales were about 570 times bigger.'], from: ['qedc', 'wsts'],
          chart: { kind: 'areas', big: { value: 795.6, name: 'Chips, US$796B' }, small: { value: 1.4, name: 'Quantum' } },
        },
        {
          kind: 'card', title: "Where makers' money came from", foot: ['Share of 99 companies asked, not of dollars.', 'They could pick more than one.'], from: ['qedc'],
          chart: { kind: 'bars', rows: [
            { name: 'Government research money', value: 52, text: '52%', slot: 3 },
            { name: 'Venture capital', value: 34, text: '34%', slot: 7 },
            { name: 'Their own budget', value: 33, text: '33%', slot: 7 },
            { name: 'Firms buying for their own site', value: 26, text: '26%', slot: 1 },
            { name: 'Governments buying the same', value: 15, text: '15%', slot: 3 },
            { name: 'Firms paying for cloud time', value: 13, text: '13%', slot: 1 },
          ] },
        },
        { kind: 'notice', tone: 'info', title: '15 in 100 had no sales at all yet', from: ['qedc'] },
      ],
    },
    'where-it-could-go': {
      tile: '1 of 5 dates met',
      credit: 'Makers, QED-C, McKinsey second-hand',
      tileCredit: 'Makers, news',
      blocks: [
        {
          kind: 'card', label: 'Dates makers set', figure: '1 of 5 met', note: 'Of the five we found due by 2025', more: true,
          from: ['ibm-2020', 'ibm-2023', 'dwave-2022', 'dwave-machine', 'rigetti-2025', 'rigetti-machine', 'ionq-2020', 'ionq-score'],
          chart: { kind: 'marks', marks: [
            { name: 'IBM', year: '2023', result: 'Met' }, { name: 'D-Wave', year: '2024', result: 'Missed' }, { name: 'Rigetti', year: '2025', result: 'Missed' },
            { name: 'IonQ', year: '2025', result: 'Not shown' }, { name: 'IonQ', year: '2025', result: 'Changed' },
          ] },
        },
        {
          kind: 'card', label: 'Sold a year by 2035', figure: 'US$43B to 71B', note: "One firm's guess", from: ['qedc', 'mckinsey-news', 'mckinsey-2035'],
          chart: {
            kind: 'forecast', years: [2024, 2046], drawnTo: 2035, top: 75, unit: 'B',
            lines: [{ name: 'QED-C', slot: 1, points: [[2025, 1.4], [2028, 3.1]] }],
            range: { name: 'McKinsey', slot: 7, from: [2028, 4.4], low: 43, high: 71 },
          },
        },
        {
          kind: 'spans', from: ['qedc', 'mckinsey-news', 'mckinsey-2035'], spans: [
            { label: 'By 2028', value: '3.1 to 4.4B', note: '2 firms', found: true },
            { label: 'By 2035', value: '43 to 71B', note: '1 firm', found: true },
            { label: '20 years', value: 'No line', note: 'Not found', found: false },
          ],
        },
        { kind: 'notice', tone: 'caution', title: '“Trillions” are not sales', second: 'US$1.3 to 2.7 trillion is what users might gain by 2035.', from: ['mckinsey-news'] },
      ],
      all: {
        label: 'Every date', credit: 'Makers, DARPA, IDC',
        blocks: [
          {
            kind: 'rows', title: 'Due by now', rows: [
              { title: 'IBM: bigger chip', second: 'December 2023', when: { top: 'End', bottom: '2023', sure: true }, tag: { label: 'Met', kind: 'good' }, from: ['ibm-2020', 'ibm-2023'] },
              { title: 'D-Wave: 7,000 parts', second: 'Over 4,400, May 2025', when: { top: 'End', bottom: '2024', sure: true }, tag: { label: 'Missed', kind: 'bad' }, from: ['dwave-2022', 'dwave-machine'] },
              { title: 'Rigetti: 99.5% accurate', second: '99.1%, April 2026', when: { top: 'End', bottom: '2025', sure: true }, tag: { label: 'Missed', kind: 'bad' }, from: ['rigetti-2025', 'rigetti-machine'] },
              { title: 'IonQ: a broad lead', second: 'Still “the goal”', when: { top: 'End', bottom: '2025', sure: true }, tag: { label: 'Not shown', kind: 'plain' }, from: ['ionq-2020', 'ionq-score'] },
              { title: 'IonQ: own score', second: 'Reached another way', when: { top: 'End', bottom: '2025', sure: true }, tag: { label: 'Changed', kind: 'plain' }, from: ['ionq-2020', 'ionq-score'] },
            ],
          },
          {
            kind: 'rows', title: 'Still to come', rows: [
              { title: 'IBM: a proven lead', second: 'IBM says yes', when: { top: 'End', bottom: '2026', sure: true }, tag: { label: 'Unsettled', kind: 'plain' }, from: ['ibm-2025', 'ibm-lead'] },
              { title: 'PsiQuantum: Brisbane', second: 'Months behind', when: { top: 'End', bottom: '2027', sure: false }, tag: { label: 'Late', kind: 'caution' }, from: ['psiquantum-late'] },
              { title: 'A machine worth its cost', second: 'DARPA: more likely than not', when: { top: 'By', bottom: '2033', sure: false }, from: ['darpa'] },
            ],
          },
          {
            kind: 'rows', title: 'Past guess', group: 'learn', rows: [
              { title: 'US$8.6B in 2027', second: ['IDC, 2021.', 'Later 7.6B'], icon: 'page', tag: { label: 'Cut', kind: 'plain' }, from: ['idc-2021', 'idc-2023'] },
            ],
          },
        ],
      },
    },
    'where-the-money-is': {
      tile: 'All six lost more than they sold',
      tileFromAll: true,
      credit: 'Company accounts',
      notes: ['Loss from the business, year to December 2025.'],
      blocks: [
        { kind: 'card', title: 'IonQ lost $4.87 for each $1 sold', foot: 'It sold the most of the six.', chart: { kind: 'coins', lost: 4.87 }, from: ['ionq-accounts'] },
        {
          kind: 'card', title: 'The loss, and your slice', foot: 'New shares pay for losses, and shrink yours.', more: true,
          from: ['qci-accounts', 'qci-newest', 'xanadu-accounts', 'rigetti-accounts', 'rigetti-newest', 'ionq-accounts', 'ionq-newest', 'dwave-accounts', 'dwave-newest', 'infleqtion-accounts'],
          chart: { kind: 'double', heads: ['Lost for each $1 sold', 'Shares now, against 2023'], rows: [
            { name: 'Quantum Computing Inc', a: { value: 75, text: 'about $75' }, b: { value: 3.4, text: '3.4 times' } },
            { name: 'Xanadu', a: { value: 15, text: 'about $15' }, b: 'Listed 2026' },
            { name: 'Rigetti', a: { value: 11.94, text: '$11.94' }, b: { value: 2.5, text: '2.5 times' } },
            { name: 'IonQ', a: { value: 4.87, text: '$4.87' }, b: { value: 1.8, text: '1.8 times' } },
            { name: 'D-Wave', a: { value: 4.08, text: '$4.08' }, b: { value: 2.7, text: '2.7 times' } },
            { name: 'Infleqtion', a: { value: 1.09, text: '$1.09' }, b: 'Listed 2026' },
          ] },
        },
        { kind: 'notice', tone: 'caution', title: 'A “profit” that was not one', second: ['IonQ showed US$563M for July to September.', 'Its business lost US$433M. The gap was mostly share price.'], from: ['ionq-newest'] },
      ],
      all: {
        label: 'Who pays for it', note: ["Loss from the business, 2025.", "Infleqtion's share is worked out.", "IonQ counts universities as commercial, so its government share is not stated."],
        blocks: [
          {
            kind: 'card', title: 'All six lost more than they sold', from: ['ionq-accounts', 'infleqtion-accounts', 'dwave-accounts', 'rigetti-accounts', 'xanadu-accounts', 'qci-accounts'],
            chart: { kind: 'lost-sold', unit: 'US$ million', rows: [
              { name: 'IonQ', lost: 633.7, sold: 130 }, { name: 'Infleqtion', lost: 35.3, sold: 32.5 }, { name: 'D-Wave', lost: 100.4, sold: 24.6 },
              { name: 'Rigetti', lost: 84.7, sold: 7.1 }, { name: 'Xanadu', lost: 69.3, sold: 4.6 }, { name: 'Quantum Computing Inc', lost: 51.1, sold: 0.7 },
            ] },
          },
          {
            kind: 'card', title: 'Your slice shrinks', foot: 'If you owned 1% of D-Wave through 2023 and did nothing.', from: ['dwave-accounts', 'dwave-newest'],
            chart: { kind: 'bars', rows: [{ name: 'In 2023', value: 1, text: '1%', slot: 2 }, { name: 'In 2026', value: 0.37, text: '0.37%', slot: 2 }] },
          },
          {
            kind: 'card', title: '2025 sales from governments', from: ['rigetti-report', 'infleqtion-accounts', 'ionq-report'],
            chart: { kind: 'bars', rows: [
              { name: 'Rigetti', value: 90.2, text: '90%', slot: 3 }, { name: 'Infleqtion', value: 78, text: '78%', slot: 3 }, { name: 'IonQ', value: null, text: 'Not stated', slot: 'quiet' },
            ] },
          },
          { kind: 'notice', tone: 'info', title: 'IonQ sold US$319M to September 2026', second: 'It lost US$1.04B. Nearly half its latest sales came from a chip factory it bought.', from: ['ionq-newest'] },
        ],
      },
    },
    companies: {
      credit: 'Company accounts',
      blocks: [
        {
          kind: 'companies', title: 'Mainly quantum', companies: [
            { symbol: 'IONQ', name: 'IonQ', what: 'Trapped ion', line: { text: 'Lost $4.87 per $1 sold', loss: true }, from: ['ionq-accounts'] },
            { symbol: 'QBTS', name: 'D-Wave', what: 'Annealing', line: { text: 'Lost $4.08 per $1 sold', loss: true }, from: ['dwave-accounts'] },
            { symbol: 'RGTI', name: 'Rigetti', what: 'Superconducting', line: { text: 'Lost $11.94 per $1 sold', loss: true }, from: ['rigetti-accounts'] },
            { name: 'Pasqal', what: 'Neutral atom', line: { text: 'Accounts: Not read', loss: false }, from: ['pasqal-listed'] },
          ],
        },
        {
          kind: 'companies', title: "Big ones: quantum's share of sales", more: true, companies: [
            { symbol: 'IBM', name: 'IBM', what: 'Builds its own machines', share: null, from: ['ibm-contracts'] },
            { symbol: 'GOOGL', name: 'Alphabet', what: 'Builds its own chips', share: null, from: ['alphabet-accounts'] },
          ],
        },
        { kind: 'notice', tone: 'info', title: 'Six of the ten mainly in quantum listed in 2026', second: 'They have little history as public companies.', from: ['infleqtion-accounts', 'horizon-newest', 'xanadu-accounts', 'quantinuum-listed', 'iqm-listed', 'pasqal-listed'] },
        { kind: 'notice', tone: 'info', title: 'On the ASX: Archer Materials', second: "No sales yet, and not on Lyra's quantum list.", from: ['archer'] },
      ],
      all: {
        label: 'Every company', credit: 'Company accounts and pages', note: ["Only the first group is on Lyra's quantum list today.", 'The others are named here for the facts.'],
        blocks: [
          {
            kind: 'app-list', title: "On Lyra's list", reasons: {
              IONQ: { why: 'Trapped-ion machines', from: ['ionq-accounts'] },
              RGTI: { why: 'Superconducting machines', from: ['rigetti-accounts'] },
              IBM: { why: 'Builds its own machines', from: ['ibm-contracts'] },
              QBTS: { why: 'Annealing machines and cloud time', from: ['dwave-accounts'] },
              QUBT: { why: 'Light-based parts', from: ['qci-accounts'] },
              COHR: { why: 'Lasers that control qubits', from: ['coherent-ion', 'coherent-quantum'] },
              BRKR: { why: 'A lab instrument for studying qubits', from: ['bruker-qubits'] },
              LIN: { why: "The cooling plant for PsiQuantum's machine", from: ['linde-cooling'] },
            },
          },
          {
            kind: 'companies', title: 'Also mainly quantum', companies: [
              { name: 'Infleqtion', what: 'Neutral-atom machines, clocks and sensors', line: { text: 'Lost $1.09 per $1 sold', loss: true }, from: ['infleqtion-accounts'] },
              { name: 'Xanadu', what: 'Light-based machines', line: { text: 'Lost about $15 per $1 sold', loss: true }, from: ['xanadu-accounts'] },
              { name: 'Quantinuum', what: 'Trapped-ion machines and software', line: { text: 'Sold US$22M, January to September 2026', loss: false }, from: ['quantinuum-newest'] },
              { name: 'IQM', what: 'Superconducting machines', line: { text: 'Sold €18M, January to September 2026', loss: false }, from: ['iqm-newest'] },
              { name: 'Horizon Quantum', what: 'Software', line: { text: 'No sales to September 2026', loss: false }, from: ['horizon-newest'] },
              { name: 'Pasqal', what: 'Neutral-atom machines', line: { text: 'Accounts: Not read', loss: false }, from: ['pasqal-listed'] },
            ],
          },
          {
            kind: 'companies', title: "Big ones: quantum's share of sales", companies: [
              { symbol: 'GOOGL', name: 'Alphabet', what: 'Builds its own chips', share: null, from: ['alphabet-accounts'] },
              { symbol: 'AMZN', name: 'Amazon', what: "Rents out other makers' machines", share: null, from: ['braket', 'amazon-accounts'] },
              { symbol: 'MSFT', name: 'Microsoft', what: 'Builds its own chip, on disputed science', share: null, from: ['microsoft-chip', 'microsoft-critique', 'microsoft-accounts'] },
              { symbol: 'NVDA', name: 'Nvidia', what: 'Its venture arm backs several makers', share: null, from: ['nvidia-accounts'] },
              { symbol: 'HON', name: 'Honeywell', what: 'Expected to keep about 48% of the votes in Quantinuum', share: null, from: ['honeywell-votes'] },
            ],
          },
          {
            kind: 'companies', title: 'Not on a stock market', companies: [
              { name: 'PsiQuantum', what: 'Large light-based machines, one near Brisbane', from: ['psiquantum'] },
              { name: 'Atom Computing', what: 'Neutral-atom machines', from: ['atom-people'] },
              { name: 'QuEra', what: 'Neutral-atom machines', from: ['quera'] },
              { name: 'Origin Quantum', what: 'Superconducting machines, China', from: ['origin'] },
              { name: 'Diraq', what: 'Qubits in silicon, founded in Sydney', from: ['diraq-people'] },
              { name: 'Silicon Quantum Computing', what: 'Qubits in silicon', from: ['sqc-people'] },
              { name: 'Q-CTRL', what: 'Software that steadies machines, founded in Sydney', from: ['qctrl'] },
            ],
          },
        ],
      },
    },
    'who-runs-them': {
      tile: '12 chiefs named',
      credit: 'Company sites and notices',
      notes: ['Initials only.', 'No photos are shown.'],
      blocks: [{ kind: 'people', people: [PEOPLE[0], PEOPLE[1], PEOPLE[2], PEOPLE[3], PEOPLE[4], PEOPLE[5]], more: true }],
      all: { label: 'All 12 companies', blocks: [{ kind: 'people', people: PEOPLE }] },
    },
    funds: {
      tile: 'Biggest is 12% quantum',
      credit: 'Fund pages',
      notes: ['Cost: a year, for each $1,000.', 'Mainly quantum: our own sum of the ten listed companies.', 'What each fund holds is at 24 Dec 2026.', "QNTM's size is from November 2026.", 'This may not be every quantum fund.', 'Funds that borrow to multiply the daily move are left out.'],
      blocks: [
        { kind: 'notice', tone: 'caution', title: 'QTUM, the biggest, is 12% quantum', from: ['qtum-holdings'] },
        { kind: 'funds', funds: FUNDS },
        {
          kind: 'card', title: 'Biggest in QNTM', from: ['qntm-holdings'],
          chart: { kind: 'bars', rows: [
            { name: 'Quantinuum', value: 3.3, text: '3.3%', slot: 1 }, { name: 'Infleqtion', value: 2.9, text: '2.9%', slot: 2 }, { name: 'IonQ', value: 2.8, text: '2.8%', slot: 3 },
            { name: 'Rigetti', value: 2.8, text: '2.8%', slot: 4 }, { name: 'Quantum Computing Inc', value: 2.7, text: '2.7%', slot: 5 },
          ] },
        },
        { kind: 'notice', tone: 'info', title: 'QC started on 9 December 2026', second: 'Tiny funds sometimes close.', from: ['qc', 'qc-facts'] },
      ],
    },
    'money-going-in': {
      tile: 'IonQ bought six firms',
      credit: 'Accounts, releases, government pages, news',
      tileCredit: "IonQ's accounts, news",
      blocks: [{
        kind: 'tabs', label: 'Kind of money', tabs: [
          { name: 'Deals', blocks: [
            {
              kind: 'card', label: 'Bought by one company, IonQ', figure: 'Six firms', note: 'Part of it paid in its own shares', from: ['skywater-done', 'ionq-report'],
              foot: 'And most of ID Quantique, US$116M. US dollars, April 2025 to July 2026.',
              chart: { kind: 'bubbles', groups: [{ name: 'Finished', finished: true, items: [
                { value: 1800, text: '$1.8B', name: 'SkyWater, a chip factory' }, { value: 1590, text: '$1.59B', name: 'Oxford Ionics, UK maker' },
                { value: 425, text: '$425M', name: 'Capella, satellites' }, { value: 306, text: '$306M', name: 'Lightsynq, links' }, { value: 182, text: '$182M', name: 'Vector Atomic, clocks' },
              ] }] },
            },
            { kind: 'rows', more: true, rows: [{ title: 'D-Wave bought Quantum Circuits', second: ['January 2026.', 'Price not confirmed'], icon: 'box', from: ['circuits-done'] }] },
          ] },
          { name: 'Private', blocks: [
            {
              kind: 'card', label: 'Biggest private round found', figure: 'US$1B', note: 'PsiQuantum, September 2025', from: ['psiquantum-round', 'quantinuum-round', 'atom-round', 'iqm-round', 'quera-round'],
              chart: { kind: 'bars', rows: [
                { name: 'PsiQuantum', value: 1000, text: 'US$1B', slot: 7 }, { name: 'Quantinuum', value: 600, text: 'US$600M', slot: 7 }, { name: 'Atom Computing', value: 355, text: 'US$355M', slot: 7 },
                { name: 'IQM', value: 320, text: 'US$320M', slot: 7 }, { name: 'QuEra', value: 230, text: 'US$230M+', slot: 7 },
              ] },
            },
            {
              // Before costs and after costs are different sums, so these are rows and never one chart.
              kind: 'rows', title: 'Joined a stock market in 2026', rows: [
                { title: 'Infleqtion', second: 'Amount not confirmed', when: { top: 'Feb', bottom: '2026', sure: true }, from: ['infleqtion-accounts'] },
                { title: 'Horizon Quantum', second: 'Amount not confirmed', when: { top: 'Mar', bottom: '2026', sure: true }, from: ['horizon-newest'] },
                { title: 'Xanadu', second: 'Before costs', when: { top: 'Mar', bottom: '2026', sure: true }, value: 'US$302M', from: ['xanadu-accounts'] },
                { title: 'Quantinuum', second: 'Before costs', when: { top: 'Jun', bottom: '2026', sure: true }, value: 'US$1.68B', from: ['quantinuum-listed'] },
                { title: 'IQM', second: 'After costs', when: { top: 'Jul', bottom: '2026', sure: true }, value: 'US$233.5M', from: ['iqm-listed'] },
                { title: 'Pasqal', second: 'About, in cash', when: { top: 'Aug', bottom: '2026', sure: true }, value: 'US$360M', from: ['pasqal-listed'] },
              ],
            },
            {
              kind: 'rows', title: 'All of 2025, counted two ways', rows: [
                { title: 'McKinsey', second: 'With stock market money', value: 'US$12.6B', from: ['mckinsey-news'] },
                { title: 'QED-C', second: 'Venture money only', value: 'US$4.9B', from: ['qedc'] },
              ],
            },
          ] },
          { name: 'Governments', blocks: [
            {
              kind: 'card', label: 'United States, nine companies', figure: 'US$2B', note: ['Letters of intent.', 'We confirmed only two as final.'], from: ['us-letters', 'us-final'],
              chart: { kind: 'tally', count: 9, done: 2, doneWords: 'Final: Quantinuum, D-Wave', restWords: 'Dashed: not confirmed' },
            },
            {
              kind: 'rows', group: 'practice', rows: [
                { title: 'United States, energy', second: ['US$125M set.', 'The rest needs Congress'], icon: 'landmark', value: 'US$625M', tag: { label: 'Part set', kind: 'plain' }, from: ['us-energy'] },
                { title: 'Australia', second: ['PsiQuantum, Queensland.', 'Amount paid not found'], icon: 'landmark', value: 'A$940M', tag: { label: 'Announced', kind: 'plain' }, from: ['australia-money'] },
                { title: 'United Kingdom', second: 'March 2026', icon: 'landmark', value: 'Up to £2B', tag: { label: 'A pledge', kind: 'plain' }, from: ['uk-pledge'] },
                { title: 'European Union', second: 'A Quantum Act', icon: 'landmark', tag: { label: 'Not law yet', kind: 'plain' }, from: ['eu-act'] },
              ],
            },
            { kind: 'notice', tone: 'caution', title: 'These are not one total', second: 'Most of it is promised, not paid.', from: ['us-letters', 'us-energy', 'uk-pledge', 'eu-act', 'australia-money'] },
          ] },
        ],
      }],
      all: { label: 'All seven deals', credit: "IonQ's accounts, news", blocks: [{ kind: 'rows', rows: DEALS }] },
    },
    'what-could-go-wrong': {
      tile: 'One fell 92%',
      credit: 'News, research papers, company accounts',
      tileCredit: 'News',
      blocks: [
        { kind: 'sentence', text: 'Wrong if ordinary computers keep matching its best claims', from: ['reply-one', 'reply-two'] },
        {
          kind: 'card', title: 'These shares have fallen hard', foot: '2022-24: highest to lowest. 2026: to mid November.', from: ['fall-2022', 'fall-13-nov', 'fall-17-nov'],
          chart: { kind: 'falls', rows: [
            { name: 'Rigetti', when: '2022-24', pct: 92 }, { name: 'D-Wave', when: '2026', pct: 63 }, { name: 'Rigetti', when: '2026', pct: 62 }, { name: 'IonQ', when: '2026', pct: 34 },
          ] },
        },
        {
          kind: 'rows', title: "What's next", rows: [
            { title: 'PsiQuantum, Brisbane', second: 'Due, running late', when: { top: 'End', bottom: '2027', sure: false }, from: ['psiquantum-late'] },
          ],
        },
        {
          kind: 'rows', title: 'It has happened before', group: 'practice', more: true, rows: [
            { title: 'Four fell over 40%', second: 'During the day, not the close', when: { top: 'Jan', bottom: '2025', sure: true }, from: ['fall-day'] },
            { title: 'One buyer can make a year', second: "D-Wave's sales more than halved", icon: 'down', from: ['dwave-newest'] },
          ],
        },
      ],
      all: {
        label: 'Sites to follow', credit: 'The sites themselves', note: ['Outside sources, free to read.', 'Places to read, not reasons to buy or sell.'], blocks: [{ kind: 'rows', rows: [
          { title: 'NIST', second: 'US awards, and plain explanations', url: 'https://www.nist.gov', from: ['site-nist'] },
          { title: "DARPA's quantum test", second: 'Which makers are still in, and how far', url: 'https://www.darpa.mil/research/programs/quantum-benchmarking-initiative', from: ['darpa'] },
          { title: 'The Quantum Insider', second: 'Daily news and company releases', url: 'https://thequantuminsider.com', from: ['site-insider'] },
          { title: 'Quantum Computing Report', second: 'News and results, some paid', url: 'https://quantumcomputingreport.com', from: ['site-report'] },
          { title: 'arXiv', second: 'New papers, not yet checked by others', url: 'https://arxiv.org/list/quant-ph/new', from: ['site-arxiv'] },
          { title: 'European Commission', second: 'European law and money', url: 'https://digital-strategy.ec.europa.eu', from: ['site-eu'] },
          { title: 'Sydney Quantum Academy', second: 'Australian news and events', url: 'https://sydneyquantum.org', from: ['site-sydney'] },
        ] }],
      },
    },
  },
});
