/**
 * The RBA Chart Pack, as a map: its 17 sections and 110 charts (the 9 Dec 2026 edition, read on the
 * RBA site on 13 Dec 2026), and which of them Lyra draws itself.
 *
 * Lyra draws a chart only from an ABS or RBA series it already reads, with the source named. A chart is
 * `drawn` when it has series ids here; `part` says the RBA's chart carries more lines than Lyra holds.
 * `private` charts are built on paid or private data (Bloomberg, LSEG, CEIC, Cotality, APRA lending
 * returns) that the RBA says is not public, so Lyra does not draw them. The rest have a free source
 * but are not drawn yet; they are said to be not drawn, never hidden. Never copy an RBA image or
 * frame its PDF: the terms forbid both.
 *
 * Keep this in step with the edition: when a new pack is published the titles are re-read from the
 * RBA's contents page, and `CHART_PACK_EDITION` moves.
 */
export const CHART_PACK_EDITION = { released: '2026-12-09', dataTo: '2026-12-03', next: '2027-02-10', charts: 110 } as const;

export const CHART_PACK_HOME = 'https://www.rba.gov.au/chart-pack/';
export const CHART_PACK_PDF = 'https://www.rba.gov.au/chart-pack/pdf/chart-pack.pdf';
export const CHART_PACK_DATA_NOTES = 'https://www.rba.gov.au/chart-pack/data-availability.html';

export interface PackChart {
  /** The RBA's own title for the chart, so a reader can find the original. */
  title: string;
  shows: string;
  /** The sources the RBA cites on the chart. */
  cited: string;
  /** Built on paid or private data the RBA says is not public. */
  private: boolean;
  /** Ids of the series Lyra draws it from (see ECONOMY_SERIES and CONTEXT_SERIES). Empty: not drawn. */
  drawn: string[];
  /** The RBA chart has more lines than the series Lyra draws. */
  part: boolean;
  /** Where Lyra's series is not what the RBA's title names, said in one sentence under the title. */
  note?: string;
}

export interface PackSection {
  slug: string;
  num: number;
  title: string;
  charts: PackChart[];
}

export const CHART_PACK: PackSection[] = [
  {
    slug: 'world-economy', num: 1, title: "World Economy",
    charts: [
      { title: "GDP Growth - World", shows: "Growth of Australia's main trading partners, weighted by exports", cited: "ABS; CEIC Data; LSEG; RBA", private: true, drawn: [], part: false },
      { title: "GDP Growth - China and India", shows: "Yearly growth in the two", cited: "CEIC Data; RBA", private: true, drawn: [], part: false },
      { title: "GDP Growth - Advanced Economies", shows: "US, euro area, Japan", cited: "LSEG", private: true, drawn: [], part: false },
      { title: "GDP Growth - East Asia", shows: "South Korea, Thailand, Singapore, Indonesia and others", cited: "CEIC Data; LSEG; RBA", private: true, drawn: [], part: false },
      { title: "Inflation - Advanced Economies", shows: "Consumer prices in US, euro area, Japan", cited: "LSEG; RBA", private: true, drawn: [], part: false },
      { title: "Inflation - China and India", shows: "Consumer prices in the two", cited: "CEIC Data", private: true, drawn: [], part: false },
      { title: "Labour Markets - Advanced Economies", shows: "Unemployment and wage growth", cited: "CEIC Data; LSEG; RBA", private: true, drawn: [], part: false },
      { title: "Inflation - East Asia", shows: "Consumer prices across the region", cited: "CEIC Data; LSEG; RBA", private: true, drawn: [], part: false },
      { title: "China - Activity Indicators", shows: "Factory survey, industrial output, investment, retail sales", cited: "CEIC Data; RBA", private: true, drawn: [], part: false },
      { title: "China - Residential Property Indicators", shows: "Prices, investment, land and floor space sold", cited: "CEIC Data; RBA", private: true, drawn: [], part: false },
      { title: "China - Total Social Financing Growth", shows: "Credit growth by borrower", cited: "CEIC Data; RBA", private: true, drawn: [], part: false },
      { title: "China - Gross Output for Selected Products", shows: "Steel, cement, glass, electricity", cited: "CEIC Data; RBA", private: true, drawn: [], part: false },
    ],
  },
  {
    slug: 'australian-growth', num: 2, title: "Australian Growth",
    charts: [
      { title: "GDP Growth", shows: "Quarterly and yearly growth", cited: "ABS", private: false, drawn: ['gdp'], part: false },
      { title: "Contributions to GDP Growth", shows: "What added to and took from growth this quarter", cited: "ABS; RBA", private: false, drawn: ['contribHousehold', 'contribGovernment', 'contribPublicInvestment', 'contribPrivateInvestment', 'contribExports'], part: true },
      { title: "Mining and Non-mining Activity", shows: "Growth split between mining and the rest", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "State Final Demand", shows: "Spending growth by state", cited: "ABS; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'australian-inflation', num: 3, title: "Australian Inflation",
    charts: [
      { title: "Consumer Price Inflation", shows: "Headline inflation over the year", cited: "ABS; RBA", private: false, drawn: ['cpi'], part: false },
      { title: "Measures of Underlying Inflation", shows: "Trimmed mean, weighted median, CPI less volatile items", cited: "ABS; RBA", private: false, drawn: ['cpiTrimmed'], part: true },
      { title: "Tradable and Non-tradable Inflation", shows: "Prices set abroad against prices set at home", cited: "ABS; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'household-sector', num: 4, title: "Household Sector",
    charts: [
      { title: "Household Income and Consumption", shows: "Real income, spending and the saving ratio", cited: "ABS; RBA", private: false, drawn: ['savingRatio'], part: true },
      { title: "Consumer Sentiment", shows: "How households feel about their finances", cited: "ANZ-Roy Morgan; Westpac and Melbourne Institute; RBA", private: false, drawn: [], part: false },
      { title: "Private Dwelling Investment", shows: "Money spent building and renovating homes", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Private Residential Building Approvals", shows: "Homes approved, houses against units", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Housing Prices and Household Debt", shows: "Both as a ratio to household income", cited: "ABS; Cotality; RBA", private: false, drawn: [], part: false },
      { title: "Household Wealth and Liabilities", shows: "Assets, debts and net wealth against income", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "Housing Prices", shows: "Yearly growth in home prices", cited: "Cotality; RBA", private: true, drawn: [], part: false },
      { title: "Housing Loan Commitments", shows: "New home loans, owner-occupier and investor", cited: "ABS; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'business-sector', num: 5, title: "Business Sector",
    charts: [
      { title: "Business Investment", shows: "Investment as a share of the economy", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Capital Expenditure - Mining and Non-mining", shows: "Spending and firms' plans", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "Business Investment Components", shows: "Engineering, buildings, machinery, other", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Industry Share of Business Investment", shows: "Which industries invest", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Labour and Profit Share of Income", shows: "How income splits between wages and profits", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "NAB Business Survey", shows: "Conditions, confidence, capacity use", cited: "NAB; RBA", private: false, drawn: [], part: false },
      { title: "Lending to Business", shows: "Loans by size of borrower", cited: "APRA; RBA", private: true, drawn: [], part: false },
      { title: "Lending to Businesses by Collateral Type", shows: "Secured and unsecured", cited: "APRA; RBA", private: true, drawn: [], part: false },
      { title: "Business Lending Rates", shows: "Average rate paid by size of loan", cited: "APRA; RBA", private: false, drawn: [], part: false },
      { title: "Lending to Selected Industries", shows: "Loans by industry", cited: "APRA; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'credit-and-money', num: 6, title: "Credit and Money",
    charts: [
      { title: "Credit and Broad Money Growth", shows: "Yearly growth in lending and in money", cited: "ABS; APRA; RBA", private: false, drawn: [], part: false },
      { title: "Credit Growth", shows: "Housing (owner and investor) and business", cited: "ABS; APRA; RBA", private: false, drawn: ['creditGrowth'], part: true, note: "Lyra draws total credit growth, not the split between housing and business." },
      { title: "Monetary Aggregates Growth", shows: "Currency, M3, broad money", cited: "ABS; APRA; RBA", private: false, drawn: [], part: false },
      { title: "Credit Growth by Sector", shows: "Housing, personal, business, total", cited: "ABS; APRA; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'factors-of-production-and-labour-market', num: 7, title: "Factors of Production and Labour Market",
    charts: [
      { title: "Factors of Production", shows: "Growth in capital and in working-age population", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "Wage Price Index Growth", shows: "Wage growth, quarterly and yearly", cited: "ABS", private: false, drawn: ['wages'], part: false },
      { title: "Capital Ratios", shows: "Capital per unit of output and per worker", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "Unit Labour Costs Growth", shows: "Labour cost per unit, productivity, earnings per hour", cited: "ABS; RBA", private: false, drawn: ['productivity'], part: true, note: "Lyra does not hold unit labour costs, so it draws output per hour worked, a related measure." },
      { title: "Employment and Participation Rates", shows: "Share of people in work or looking", cited: "ABS", private: false, drawn: ['participation'], part: true },
      { title: "Employment and Hours Worked", shows: "Jobs, total hours, average hours", cited: "ABS; RBA", private: false, drawn: ['jobsGrowth', 'hoursWorked'], part: true },
      { title: "Labour Underutilisation Rates", shows: "Unemployment plus underemployment", cited: "ABS", private: false, drawn: ['unemployment', 'underemployment'], part: false, note: "Lyra draws unemployment and underemployment as two lines where the RBA adds them into one rate." },
      { title: "Job Vacancies and Advertisements", shows: "Open jobs as a share of the workforce", cited: "ABS; Jobs and Skills Australia; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'regions-and-industry', num: 8, title: "Regions and Industry",
    charts: [
      { title: "State Share of Output", shows: "Each state's share of the economy", cited: "ABS", private: false, drawn: [], part: false },
      { title: "State Unemployment Rates", shows: "Unemployment by state", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Industry Share of Output", shows: "Each industry's share", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Employment Growth by Industry", shows: "Jobs added by industry since 2013", cited: "ABS", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'government', num: 9, title: "Government",
    charts: [
      { title: "Australian Government Budget Balance", shows: "Surplus or deficit as a share of the economy", cited: "Australian Treasury", private: false, drawn: [], part: false },
      { title: "State Budget Balances", shows: "The states' combined balance", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Public Construction Work Done", shows: "Public building and engineering", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Taxation Revenue Growth", shows: "Growth in tax take by type", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Components of Public Demand", shows: "Government spending and investment", cited: "ABS; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'commodity-prices', num: 10, title: "Commodity Prices",
    charts: [
      { title: "RBA Index of Commodity Prices", shows: "Prices of what Australia exports", cited: "RBA", private: false, drawn: ['commodityPrices'], part: true },
      { title: "Oil and LNG Prices", shows: "Brent oil and Asian gas", cited: "Bloomberg; LSEG; RBA", private: true, drawn: [], part: false },
      { title: "Bulk Commodity Prices", shows: "Iron ore, thermal coal, coking coal", cited: "ABS; Bloomberg; RBA", private: true, drawn: [], part: false },
      { title: "Terms of Trade", shows: "Export prices against import prices", cited: "ABS; RBA", private: false, drawn: ['termsOfTrade'], part: true },
    ],
  },
  {
    slug: 'balance-of-payments-and-external-position', num: 11, title: "Balance of Payments and External Position",
    charts: [
      { title: "Export Volumes", shows: "Resources, services, rural, manufactured", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "Resource Exports", shows: "Iron ore, coal, LNG volumes", cited: "ABS; Dept of Industry, Science, Energy and Resources; RBA", private: true, drawn: [], part: false },
      { title: "Import Volumes", shows: "By type of good", cited: "ABS", private: false, drawn: [], part: false },
      { title: "Exports by Destination", shows: "Share going to China, Japan, Korea, India", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "Current Account Balance", shows: "Trade and income balance with the world", cited: "ABS", private: false, drawn: ['currentAccount'], part: true },
      { title: "Saving and Investment", shows: "National saving against investment", cited: "ABS; RBA", private: false, drawn: [], part: false },
      { title: "External Position", shows: "What Australia owes and owns abroad", cited: "ABS; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'central-bank-balance-sheets-and-bond-purchases', num: 12, title: "Central Bank Balance Sheets and Bond Purchases",
    charts: [
      { title: "RBA Assets", shows: "What the RBA holds", cited: "RBA", private: false, drawn: [], part: false },
      { title: "RBA Liabilities", shows: "What it owes: banknotes, settlement balances, deposits", cited: "RBA", private: false, drawn: [], part: false },
      { title: "Central Bank Total Assets", shows: "Balance sheets compared across countries", cited: "Central banks; LSEG; RBA", private: true, drawn: [], part: false },
      { title: "Central Bank Government Bond Holdings", shows: "Share of government bonds each holds", cited: "Central banks; debt offices; LSEG; RBA", private: true, drawn: [], part: false },
    ],
  },
  {
    slug: 'interest-rates', num: 13, title: "Interest Rates",
    charts: [
      { title: "Australian Cash Rate Target", shows: "The cash rate over time", cited: "RBA", private: false, drawn: ['cashRate'], part: false, note: "Lyra draws the cash rate as a monthly average, not the target itself, so it can sit between the target's steps." },
      { title: "Policy Interest Rates", shows: "US, euro area, Japan", cited: "Central banks", private: false, drawn: [], part: false },
      { title: "Australian Cash Rate and 90-day Bill Yield", shows: "Cash rate, bill yield, real cash rate", cited: "ABS; AFMA; ASX; RBA", private: false, drawn: [], part: false },
      { title: "Policy Interest Rates - Selected Advanced Economies", shows: "Canada, NZ, UK, Sweden, Switzerland", cited: "Central banks", private: false, drawn: [], part: false },
      { title: "Monetary Policy - China", shows: "China's rates and reserve ratios", cited: "CEIC Data; RBA", private: true, drawn: [], part: false },
      { title: "10-year Australian Government Bond Yield", shows: "Long-term government borrowing cost", cited: "Bloomberg; RBA", private: false, drawn: ['bondYield10'], part: false },
      { title: "10-year Government Bond Yields", shows: "US, Germany, Japan, China", cited: "CEIC Data; LSEG", private: true, drawn: [], part: false },
      { title: "Spread between Australian 10-year Bond Yield and the Cash Rate", shows: "Long rate less short rate", cited: "RBA", private: false, drawn: [], part: false },
      { title: "Australian Non-financial Corporate Bond Yields", shows: "What companies pay to borrow", cited: "Bloomberg; RBA", private: true, drawn: [], part: false },
      { title: "Differential between Australian and US 10-year Yields", shows: "Australian less US long rate", cited: "Bloomberg; LSEG; RBA", private: true, drawn: [], part: false },
      { title: "Australian Non-financial Corporate Bond Spreads", shows: "Company yield over government", cited: "Bloomberg; RBA", private: true, drawn: [], part: false },
      { title: "US Corporate Bond Yields", shows: "By credit rating", cited: "ICE Data", private: true, drawn: [], part: false },
      { title: "Chinese Corporate Bond Yields", shows: "High and low rated", cited: "CEIC Data", private: true, drawn: [], part: false },
      { title: "US Corporate Bond Spreads", shows: "Over US government bonds", cited: "Bloomberg; ICE Data", private: true, drawn: [], part: false },
      { title: "Average Housing Interest Rates", shows: "Variable and fixed, new and existing loans", cited: "APRA; banks' websites; CANSTAR; RBA", private: false, drawn: ['homeLoanRate'], part: true, note: "Lyra draws the standard variable rate banks advertise to owner-occupiers, not the average rate paid." },
      { title: "Fixed Housing Interest Rates", shows: "Three-year fixed against the swap rate", cited: "Banks' websites; CANSTAR; LSEG; RBA", private: false, drawn: [], part: false },
      { title: "Housing Interest Rates - Outstanding Loans", shows: "Owner and investor, by repayment type", cited: "APRA; RBA", private: false, drawn: [], part: false },
      { title: "Australian Business Lending Rates", shows: "By size of business", cited: "APRA; RBA", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'share-markets', num: 14, title: "Share Markets",
    charts: [
      { title: "Share Price Accumulation Indices", shows: "ASX 200 against world shares, with dividends", cited: "Bloomberg; RBA", private: true, drawn: [], part: false },
      { title: "Advanced Economies' Share Price Indices", shows: "US, euro area, Japan", cited: "Bloomberg; RBA", private: true, drawn: [], part: false },
    ],
  },
  {
    slug: 'bond-issuance', num: 15, title: "Bond Issuance",
    charts: [
      { title: "Bonds on Issue in Australia", shows: "", cited: "Bloomberg; KangaNews; Private Placement Monitor; Dealogic", private: true, drawn: [], part: false },
      { title: "Total Non-government Bonds", shows: "", cited: "Bloomberg; KangaNews; Private Placement Monitor; Dealogic", private: true, drawn: [], part: false },
      { title: "Non-government Bond Issuance", shows: "", cited: "Bloomberg; KangaNews; Private Placement Monitor; Dealogic", private: true, drawn: [], part: false },
      { title: "Non-government Bonds in Australia", shows: "", cited: "Bloomberg; KangaNews; Private Placement Monitor; Dealogic", private: true, drawn: [], part: false },
      { title: "US and Euro Corporate Bond Issuance", shows: "", cited: "Bloomberg; KangaNews; Private Placement Monitor; Dealogic", private: true, drawn: [], part: false },
    ],
  },
  {
    slug: 'exchange-rates', num: 16, title: "Exchange Rates",
    charts: [
      { title: "Australian Dollar Trade-weighted Index", shows: "The dollar against a basket, nominal and real", cited: "ABS; LSEG; RBA; WM/Reuters", private: false, drawn: [], part: false },
      { title: "Official Reserve Assets", shows: "The RBA's foreign reserves", cited: "RBA", private: false, drawn: [], part: false },
      { title: "Australian Dollar", shows: "Against the US dollar, yen and euro", cited: "Bloomberg", private: false, drawn: ['dollar'], part: true },
      { title: "US Dollar", shows: "Against the euro and yen", cited: "Bloomberg; Eurostat", private: false, drawn: [], part: false },
      { title: "G3 Nominal Trade-weighted Indices", shows: "US dollar, euro, yen baskets", cited: "BIS; Bloomberg; Federal Reserve", private: false, drawn: [], part: false },
    ],
  },
  {
    slug: 'banking-indicators', num: 17, title: "Banking Indicators",
    charts: [
      { title: "Australian Bank Profits", shows: "Profit and bad-debt charges", cited: "APRA; RBA", private: false, drawn: [], part: false },
      { title: "Australian Bank Profitability", shows: "Return on equity", cited: "APRA; banks' annual reports; RBA", private: false, drawn: [], part: false },
      { title: "Major Banks' Net Interest Margin", shows: "The gap between what banks earn and pay", cited: "Banks' financial reports; RBA", private: true, drawn: [], part: false },
      { title: "Banks' Non-performing Assets - Global", shows: "Bad loans, whole group", cited: "APRA", private: false, drawn: [], part: false },
      { title: "Banks' Non-performing Assets - Domestic", shows: "Bad loans by type", cited: "APRA; RBA", private: false, drawn: [], part: false },
      { title: "Capital Ratios", shows: "How much capital banks hold against risk", cited: "APRA", private: false, drawn: [], part: false },
      { title: "Funding Composition of Banks", shows: "Deposits, debt, equity shares", cited: "ABS; APRA; Bloomberg; LSEG; RBA", private: true, drawn: [], part: false },
    ],
  },
];
