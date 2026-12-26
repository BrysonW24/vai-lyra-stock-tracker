/**
 * The funds Lyra calls index funds: 27 that follow one broad share index, each with that index and its issuer's own page.
 *
 * The price source calls every fund a fund and never says which follow an index, so this is kept by hand. A fund of
 * bonds, property, gold, bitcoin, borrowed money, one industry, a mix of funds or hand-picked shares does not belong:
 * its index would have to be added to BROAD_INDEXES first. A missing fund is shown as "a fund", never as a company.
 *
 * Checked 26 Dec 2026. State Street, Betashares, Invesco's QQQ page, and iShares' US, IOZ and IOO pages were opened.
 * The rest (Vanguard, Schwab, QQQM and iShares' ASX IVV) refuse automated reads or show no details, so their index is from a web
 * search limited to the issuer's site.
 */
export const BROAD_INDEXES = [
  'S&P 500',
  'S&P Total Market',
  'Morningstar US Total Market',
  'Dow Jones US Broad Stock Market',
  'Nasdaq-100',
  'Dow Jones Industrial Average',
  'Russell 2000',
  'FTSE Global All Cap',
  'FTSE Developed All Cap ex US',
  'FTSE All-World ex US',
  'S&P/ASX 200',
  'S&P/ASX 300',
  'Solactive Australia 200',
  'MSCI World ex Australia',
  'MSCI World ex Australia, hedged to Australian dollars',
  'Solactive GBS Developed Markets ex Australia Large & Mid Cap',
  'S&P Global 100',
  'FTSE Asia Pacific ex Japan, Australia and New Zealand',
] as const;

export interface IndexFund {
  index: (typeof BROAD_INDEXES)[number];
  /** The issuer's own page for it. */
  page: string;
}

const SSGA_US = 'https://www.ssga.com/us/en/intermediary/etfs';
const SSGA_AU = 'https://www.ssga.com/au/en_gb/intermediary/etfs';
const VANGUARD_US = 'https://advisors.vanguard.com/investments/products';
const VANGUARD_AU = 'https://www.vanguard.com.au/personal/invest-with-us/etf?portId=';

export const INDEX_FUNDS: Readonly<Record<string, IndexFund>> = {
  // Listed in the US.
  SPY: { index: 'S&P 500', page: `${SSGA_US}/state-street-spdr-sp-500-etf-trust-spy` },
  SPYM: { index: 'S&P 500', page: `${SSGA_US}/state-street-spdr-portfolio-sp-500-etf-spym` },
  VOO: { index: 'S&P 500', page: `${VANGUARD_US}/voo/vanguard-sp-500-etf` },
  IVV: { index: 'S&P 500', page: 'https://www.ishares.com/us/products/239726/ishares-core-sp-500-etf' },
  VTI: { index: 'Morningstar US Total Market', page: `${VANGUARD_US}/vti/vanguard-morningstar-total-stock-market-etf` },
  ITOT: { index: 'S&P Total Market', page: 'https://www.ishares.com/us/products/239724/ishares-core-s-p-total-u-s-stock-market-etf' },
  SCHB: { index: 'Dow Jones US Broad Stock Market', page: 'https://www.schwabassetmanagement.com/products/schb' },
  QQQ: { index: 'Nasdaq-100', page: 'https://www.invesco.com/qqq-etf/en/home.html' },
  QQQM: { index: 'Nasdaq-100', page: 'https://www.invesco.com/us/en/financial-products/etfs/invesco-nasdaq-100-etf.html' },
  DIA: { index: 'Dow Jones Industrial Average', page: `${SSGA_US}/state-street-spdr-dow-jones-industrial-average-etf-trust-dia` },
  IWM: { index: 'Russell 2000', page: 'https://www.ishares.com/us/products/239710/ishares-russell-2000-etf' },
  VT: { index: 'FTSE Global All Cap', page: `${VANGUARD_US}/vt/vanguard-total-world-stock-etf` },
  VEA: { index: 'FTSE Developed All Cap ex US', page: `${VANGUARD_US}/vea/vanguard-ftse-developed-markets-etf` },
  // Listed on the ASX.
  'STW.AX': { index: 'S&P/ASX 200', page: `${SSGA_AU}/state-street-spdr-spasx-200-etf-stw` },
  'IOZ.AX': { index: 'S&P/ASX 200', page: 'https://www.blackrock.com/au/products/251852/ishares-core-s-p-asx-200-etf' },
  'A200.AX': { index: 'Solactive Australia 200', page: 'https://www.betashares.com.au/fund/australia-200-etf/' },
  'VAS.AX': { index: 'S&P/ASX 300', page: `${VANGUARD_AU}8205` },
  'IVV.AX': { index: 'S&P 500', page: 'https://www.blackrock.com/au/products/275304/' },
  'SPY.AX': { index: 'S&P 500', page: `${SSGA_AU}/state-street-spdr-sp-500-etf-spy` },
  'NDQ.AX': { index: 'Nasdaq-100', page: 'https://www.betashares.com.au/fund/nasdaq-100-etf/' },
  'VTS.AX': { index: 'Morningstar US Total Market', page: `${VANGUARD_AU}0970` },
  'VEU.AX': { index: 'FTSE All-World ex US', page: `${VANGUARD_AU}0991` },
  'VGS.AX': { index: 'MSCI World ex Australia', page: `${VANGUARD_AU}8212` },
  'VGAD.AX': { index: 'MSCI World ex Australia, hedged to Australian dollars', page: `${VANGUARD_AU}8213` },
  'BGBL.AX': { index: 'Solactive GBS Developed Markets ex Australia Large & Mid Cap', page: 'https://www.betashares.com.au/fund/global-shares-etf/' },
  'IOO.AX': { index: 'S&P Global 100', page: 'https://www.blackrock.com/au/products/273428/ishares-global-100-etf' },
  'VAE.AX': { index: 'FTSE Asia Pacific ex Japan, Australia and New Zealand', page: `${VANGUARD_AU}8215` },
};
