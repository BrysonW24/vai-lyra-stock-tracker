"""
The words that file a story under a theme: whole names and real phrases, never an everyday word.

How a term is read (attach.py does the matching):
  - lower case: any case matches, a plural "s" is allowed, and a hyphen counts as a space
    ("rare earth" finds "Rare Earths" and "rare-earth").
  - with a capital: matched exactly as written ("SMR", "HBM", "Helion"), because the same letters in
    lower case are often an ordinary word.

Before adding a term, ask whether a story could use it and be about something else. "plant", "grid",
"space", "capital" and "stock" all could, and did: on 25 Dec 2026 those words, taken from company and
supply-chain names, filed a casino's debt offering under Fusion Energy.
"""

from __future__ import annotations

THEME_PHRASES: dict[str, tuple[str, ...]] = {
    "agi-infrastructure": (
        "data center", "data centre", "datacenter", "datacentre", "hyperscaler", "hyperscale", "neocloud",
        "AI infrastructure", "AI factory", "AI factories", "AI cloud", "AI campus", "AI compute",
        "AI accelerator", "AI supercomputer", "GPU cluster", "GPU cloud", "GPU", "GPUs", "colocation",
        "optical interconnect", "co-packaged optics", "liquid cooling", "HBM", "high bandwidth memory", "CoreWeave",
        "Nebius", "Crusoe", "Stargate",
    ),
    "space-economy": (
        "satellite", "spacecraft", "spacewalk", "space station", "space force", "space launch", "space economy",
        "space industry", "space company", "space startup", "space security", "launch vehicle", "space defense",
        "space policy", "space program", "reusable rocket", "recoverable rocket", "low earth orbit",
        "geostationary orbit", "in orbit", "orbital launch", "orbital data center", "rocket launch", "rocket engine",
        "rocket report", "launch pad", "launchpad", "crewed mission", "lunar", "moon mission", "Mars mission",
        "Moon Base", "Moon landing", "Artemis", "Starship", "Falcon 9", "Falcon Heavy", "Starlink", "SpaceX",
        "NASA Awards", "NASA Selects", "Blue Origin", "New Glenn", "Cape Canaveral", "Space Launch System",
        "Orion spacecraft",
    ),
    "power-grid": (
        "power grid", "electric grid", "electricity grid", "electrical grid", "grid operator", "grid management",
        "State Grid", "grid interconnection", "grid connection", "grid storage", "grid scale", "grid reliability",
        "microgrid", "transmission line", "transmission project", "power transmission", "high voltage transmission",
        "high voltage line", "high voltage cable", "power line", "substation", "switchgear", "power transformer",
        "solid state transformer", "grid transformer", "battery storage", "energy storage", "BESS",
        "electricity demand", "power demand", "electricity generation", "generating capacity", "electric utility",
        "electricity", "the grid", "grid power", "grid equipment", "grid infrastructure", "grid upgrade",
        "grid expansion", "grid buildout", "grid investment", "grid capacity", "grid modernization",
        "grid modernisation", "Texas grid", "US grid", "U.S. grid", "transmission cost", "transmission spending",
        "transformer shortage", "transformer steel", "ERCOT", "PJM", "MISO", "National Grid",
    ),
    "nuclear-uranium": (
        "uranium", "nuclear power", "nuclear energy", "nuclear plant", "nuclear power plant", "nuclear reactor",
        "nuclear fuel", "nuclear capacity", "nuclear generation", "nuclear project", "nuclear unit",
        "nuclear new build", "nuclear safety", "nuclear industry", "nuclear operator", "nuclear regulator",
        "nuclear regulatory commission", "small modular reactor", "modular reactor", "microreactor",
        "research reactor", "molten salt reactor", "SMR", "SMRs", "NPP", "HALEU", "Westinghouse AP1000", "AP1000",
        "TerraPower", "Kazatomprom",
    ),
    "semiconductors": (
        "semiconductor", "chipmaker", "chip maker", "chip making", "chipmaking", "chip design", "chip designer",
        "chip production", "chip factory", "chip plant", "chip fab", "chip industry", "chip firm", "chip company",
        "chip export", "chip ban", "chip bill", "chip curb", "chip stock", "AI chip", "memory chip", "memory maker",
        "wafer", "lithography", "advanced packaging", "chiplet", "foundry", "DRAM", "NAND", "HBM", "EUV", "SoC",
        "SoCs", "FPGA", "ASIC", "silicon photonics", "silicon carbide", "gallium nitride", "TSMC", "ASML", "Intel", "Micron",
        "SK Hynix", "SK hynix", "Qualcomm", "AMD", "Samsung Foundry", "Tokyo Electron", "Applied Materials",
        "Lam Research",
    ),
    "critical-minerals": (
        "critical mineral", "rare earth", "strategic mineral", "battery metal", "battery material",
        "permanent magnet", "lithium mine", "lithium project", "lithium producer", "lithium price", "lithium miner",
        "graphite", "cobalt", "gallium", "germanium", "antimony", "tungsten", "niobium", "neodymium", "copper mine",
        "copper project", "copper producer", "copper miner", "copper price", "copper gold", "nickel mine",
        "nickel project", "Reko Diq", "Cobre Panama",
    ),
    "defence-drones": (
        "drone", "unmanned aircraft", "unmanned aerial", "unmanned surface", "unmanned system",
        "autonomous vehicle fleet", "loitering munition", "munition", "missile", "missile defense", "missile defence",
        "air defense", "air defence", "fighter jet", "warship", "frigate", "destroyer", "submarine",
        "defense contractor", "defence contractor", "defense contract", "defense budget", "defence budget",
        "defense spending", "defence spending", "defense bill", "defense industry", "defence industry",
        "defense technology", "defence technology", "defense tech", "defence tech", "arms sale", "weapons system",
        "weapon system", "warfighter", "counter-UAS", "C-UAS", "Golden Dome", "Pentagon", "Army", "Navy", "Air Force",
        "Marine Corps", "F-35", "F/A-XX", "Anduril", "Raytheon", "RTX", "General Dynamics", "BAE Systems",
        "Rheinmetall",
    ),
    "robotics-automation": (
        "robot", "robotic", "humanoid", "cobot", "robotaxi", "exoskeleton", "physical AI", "embodied AI",
        "warehouse automation", "industrial automation", "factory automation", "Boston Dynamics", "Agility Robotics",
        "Unitree", "Figure AI",
    ),
    "cybersecurity": (
        "cybersecurity", "cyber security", "cyberattack", "cyber attack", "cyber defense", "cyber defence",
        "cyber command", "cyber threat", "ransomware", "malware", "infostealer", "phishing", "data breach",
        "security breach", "cybercriminal", "zero day", "botnet", "hacker", "hacking", "hacked",
        "exploited vulnerability", "critical vulnerability", "critical flaw", "security flaw",
        "security vulnerability", "security update", "authentication bypass", "remote code execution",
        "code injection", "supply chain attack", "threat actor", "CISA", "CVE", "View CSAF",
    ),
    "quantum-computing": (
        "quantum computing", "quantum computer", "quantum processor", "quantum hardware", "quantum software",
        "quantum technology", "quantum technologies", "quantum infrastructure", "quantum network",
        "quantum networking", "quantum communication", "quantum internet", "quantum resource", "quantum sensing",
        "quantum error correction", "quantum chip", "quantum algorithm", "quantum advantage", "quantum startup",
        "quantum system", "quantum key distribution", "quantum research", "quantum timeline", "post quantum",
        "logical qubit", "qubit", "PQC", "Quantinuum", "PsiQuantum", "Pasqal", "Xanadu", "Infleqtion", "IQM",
        "Quantum AI",
    ),
    "fusion-energy": (
        "nuclear fusion", "fusion energy", "fusion power", "fusion reactor", "fusion plant", "fusion pilot plant",
        "fusion machine", "fusion device", "fusion startup", "fusion company", "fusion developer", "fusion magnet",
        "fusion fuel", "fusion research", "fusion industry", "inertial fusion", "laser fusion", "magnetic fusion",
        "tokamak", "stellarator", "fusion plasma", "Commonwealth Fusion", "Helion Energy", "TAE Technologies", "ITER",
        "Zap Energy", "Tokamak Energy", "Proxima Fusion", "UKAEA", "General Fusion", "Type One Energy",
    ),
}

# Companies whose business is far wider than the theme the map gives them. Their name alone says nothing
# about the theme (a Windows bug is not AI infrastructure), so they count only beside one of its phrases.
BROAD_COMPANIES = frozenset({
    "5801.T", "AAPL", "AI.PA", "AMBA", "AMPX", "ARM", "ASML", "ATI", "AVGO", "BRKR", "CAT", "CEG", "CLF", "COHR",
    "CRS", "E", "ETN", "FORM", "GEV", "GOOGL", "HEI", "HUBB", "HWM", "IBM", "KTOS", "LDOS", "LIN", "MOD", "MSFT",
    "NUE", "NVDA", "PLTR", "RRX", "SCCO", "SERV", "SYM", "TSLA", "TSM", "TXN", "VST",
})

# A headline calls most companies by the first word of their name ("Rigetti", "Northrop"), so that is what is looked
# for. These first words are an ordinary word, a person, a place, a metal, a currency or someone else's name, so the
# whole name on the company list is looked for instead.
WHOLE_NAME_ONLY = frozenset({
    "AMSC", "APLD", "ASTS", "ATEN", "CRDO", "DRS", "FEIM", "FLNC", "IRDM", "ISRG", "LAC", "LUNR", "MP", "MRCY", "ONTO",
    "PANW", "PL", "POWL", "PWR", "QUBT", "RCAT", "RKLB", "UMAC", "USAR", "UUUU", "VOYG",
})
# The four whose name on the list is not what a headline prints either ("IREN" is found as a ticker).
HEADLINE_NAMES = {"EOSE": "Eos Energy", "IREN": "Iren", "MYRG": "MYR Group", "TMC": "The Metals Company"}

# Phrases that hold a theme's word and mean something else. Taken out of the text before anything is looked for, by the
# same rule for capitals: "Old Navy" is the shop, "old Navy site" is not. "#" stands for a model number,
# four figures ending in 0: "RTX 5090", never "RTX 3% higher" or "RTX 2026 outlook".
ORDINARY_PHRASES = (
    "Old Navy", "Navy Federal", "Salvation Army", "Army of", "Cobalt Strike", "COBALT STRIKE", "cobalt blue", "Microsoft Foundry",
    "Azure AI Foundry", "Palantir Foundry", "Threat Intel", "House Intel", "Senate Intel", "Intel Committee",
    "Lunar New Year", "satellite office", "satellite campus", "submarine cable", "off the grid", "Clean Energy Fuels",
    "back of the grid", "front of the grid",  # motor racing
    "NVIDIA RTX", "Nvidia RTX", "GeForce RTX", "RTX Spark", "RTX PRO", "RTX AI", "RTX GPU", "RTX PC",  # graphics cards
    "RTX #",
)
