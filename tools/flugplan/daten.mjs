// Stammdaten für den Flugplan CGN: Flughäfen (IATA → Ort, Land), Länder, Schengen, Airlines.

// IATA → [deutscher Ortsname, ISO-Ländercode]
export const AIRPORTS = {
  // Deutschland
  BER: ['Berlin', 'DE'], MUC: ['München', 'DE'], HAM: ['Hamburg', 'DE'], DRS: ['Dresden', 'DE'], LEJ: ['Leipzig/Halle', 'DE'],
  FRA: ['Frankfurt', 'DE'], STR: ['Stuttgart', 'DE'], NUE: ['Nürnberg', 'DE'], FMM: ['Memmingen', 'DE'], SXF: ['Berlin', 'DE'],
  // Österreich, Schweiz
  VIE: ['Wien', 'AT'], SZG: ['Salzburg', 'AT'], GRZ: ['Graz', 'AT'], KLU: ['Klagenfurt', 'AT'], INN: ['Innsbruck', 'AT'], LNZ: ['Linz', 'AT'],
  ZRH: ['Zürich', 'CH'], GVA: ['Genf', 'CH'], BSL: ['Basel', 'CH'], EAP: ['Basel', 'CH'],
  // Spanien
  PMI: ['Palma de Mallorca', 'ES'], BCN: ['Barcelona', 'ES'], MAD: ['Madrid', 'ES'], AGP: ['Malaga', 'ES'], ALC: ['Alicante', 'ES'],
  VLC: ['Valencia', 'ES'], SVQ: ['Sevilla', 'ES'], IBZ: ['Ibiza', 'ES'], MAH: ['Menorca', 'ES'], GRO: ['Girona', 'ES'], REU: ['Reus', 'ES'],
  TFS: ['Teneriffa-Süd', 'ES'], TFN: ['Teneriffa-Nord', 'ES'], LPA: ['Gran Canaria', 'ES'], FUE: ['Fuerteventura', 'ES'], ACE: ['Lanzarote', 'ES'],
  SPC: ['La Palma', 'ES'], XRY: ['Jerez', 'ES'], BIO: ['Bilbao', 'ES'], SCQ: ['Santiago de Compostela', 'ES'], RMU: ['Murcia', 'ES'], LEI: ['Almería', 'ES'],
  // Portugal
  LIS: ['Lissabon', 'PT'], OPO: ['Porto', 'PT'], FAO: ['Faro', 'PT'], FNC: ['Funchal', 'PT'], PDL: ['Ponta Delgada', 'PT'],
  // Italien
  FCO: ['Rom-Fiumicino', 'IT'], CIA: ['Rom-Ciampino', 'IT'], MXP: ['Mailand-Malpensa', 'IT'], LIN: ['Mailand-Linate', 'IT'], BGY: ['Mailand-Bergamo', 'IT'],
  BLQ: ['Bologna', 'IT'], VCE: ['Venedig', 'IT'], TSF: ['Treviso', 'IT'], NAP: ['Neapel', 'IT'], PMO: ['Palermo', 'IT'], CTA: ['Catania', 'IT'],
  BRI: ['Bari', 'IT'], BDS: ['Brindisi', 'IT'], CAG: ['Cagliari', 'IT'], OLB: ['Olbia', 'IT'], AHO: ['Alghero', 'IT'], PSA: ['Pisa', 'IT'],
  FLR: ['Florenz', 'IT'], TRN: ['Turin', 'IT'], GOA: ['Genua', 'IT'], VRN: ['Verona', 'IT'], SUF: ['Lamezia Terme', 'IT'], PSR: ['Pescara', 'IT'],
  TPS: ['Trapani', 'IT'], CUF: ['Cuneo', 'IT'], AOI: ['Ancona', 'IT'], TRS: ['Triest', 'IT'],
  // Frankreich, Benelux
  CDG: ['Paris-CDG', 'FR'], ORY: ['Paris-Orly', 'FR'], NCE: ['Nizza', 'FR'], MRS: ['Marseille', 'FR'], LYS: ['Lyon', 'FR'], TLS: ['Toulouse', 'FR'],
  BOD: ['Bordeaux', 'FR'], NTE: ['Nantes', 'FR'], BIA: ['Bastia', 'FR'], AJA: ['Ajaccio', 'FR'], MPL: ['Montpellier', 'FR'],
  AMS: ['Amsterdam', 'NL'], RTM: ['Rotterdam', 'NL'], EIN: ['Eindhoven', 'NL'], BRU: ['Brüssel', 'BE'], CRL: ['Brüssel-Charleroi', 'BE'], LUX: ['Luxemburg', 'LU'],
  // Nordeuropa
  CPH: ['Kopenhagen', 'DK'], BLL: ['Billund', 'DK'], OSL: ['Oslo', 'NO'], BGO: ['Bergen', 'NO'], ARN: ['Stockholm', 'SE'], GOT: ['Göteborg', 'SE'],
  HEL: ['Helsinki', 'FI'], RVN: ['Rovaniemi', 'FI'], KTT: ['Kittilä', 'FI'], KEF: ['Reykjavík', 'IS'], RIX: ['Riga', 'LV'], TLL: ['Tallinn', 'EE'],
  VNO: ['Vilnius', 'LT'], KUN: ['Kaunas', 'LT'],
  // Mittel-/Osteuropa (Schengen)
  WAW: ['Warschau', 'PL'], WMI: ['Warschau-Modlin', 'PL'], KRK: ['Krakau', 'PL'], GDN: ['Danzig', 'PL'], KTW: ['Kattowitz', 'PL'], WRO: ['Breslau', 'PL'],
  POZ: ['Posen', 'PL'], RZE: ['Rzeszów', 'PL'], LUZ: ['Lublin', 'PL'], SZZ: ['Stettin', 'PL'],
  PRG: ['Prag', 'CZ'], BTS: ['Bratislava', 'SK'], KSC: ['Košice', 'SK'], BUD: ['Budapest', 'HU'], DEB: ['Debrecen', 'HU'], LJU: ['Ljubljana', 'SI'],
  ZAG: ['Zagreb', 'HR'], SPU: ['Split', 'HR'], DBV: ['Dubrovnik', 'HR'], PUY: ['Pula', 'HR'], ZAD: ['Zadar', 'HR'], RJK: ['Rijeka', 'HR'],
  OTP: ['Bukarest', 'RO'], CLJ: ['Cluj-Napoca', 'RO'], TSR: ['Timișoara', 'RO'], IAS: ['Iași', 'RO'], SBZ: ['Sibiu', 'RO'], SCV: ['Suceava', 'RO'], CRA: ['Craiova', 'RO'],
  SOF: ['Sofia', 'BG'], VAR: ['Varna', 'BG'], BOJ: ['Burgas', 'BG'], PDV: ['Plowdiw', 'BG'],
  MLA: ['Malta', 'MT'],
  // Griechenland
  ATH: ['Athen', 'GR'], SKG: ['Thessaloniki', 'GR'], HER: ['Heraklion', 'GR'], CHQ: ['Chania', 'GR'], RHO: ['Rhodos', 'GR'], KGS: ['Kos', 'GR'],
  CFU: ['Korfu', 'GR'], ZTH: ['Zakynthos', 'GR'], JMK: ['Mykonos', 'GR'], JTR: ['Santorini', 'GR'], KVA: ['Kavala', 'GR'], PVK: ['Preveza', 'GR'],
  SMI: ['Samos', 'GR'], EFL: ['Kefalonia', 'GR'], MJT: ['Mytilini', 'GR'], KLX: ['Kalamata', 'GR'], VOL: ['Volos', 'GR'],
  // Vereinigtes Königreich, Irland
  LHR: ['London-Heathrow', 'GB'], LGW: ['London-Gatwick', 'GB'], STN: ['London-Stansted', 'GB'], LTN: ['London-Luton', 'GB'], LCY: ['London-City', 'GB'],
  SEN: ['London-Southend', 'GB'], MAN: ['Manchester', 'GB'], BHX: ['Birmingham', 'GB'], EDI: ['Edinburgh', 'GB'], GLA: ['Glasgow', 'GB'],
  BRS: ['Bristol', 'GB'], LBA: ['Leeds Bradford', 'GB'], NCL: ['Newcastle', 'GB'], EMA: ['East Midlands', 'GB'], LPL: ['Liverpool', 'GB'],
  BFS: ['Belfast', 'GB'], ABZ: ['Aberdeen', 'GB'], EXT: ['Exeter', 'GB'], SOU: ['Southampton', 'GB'],
  DUB: ['Dublin', 'IE'], ORK: ['Cork', 'IE'], SNN: ['Shannon', 'IE'], NOC: ['Knock', 'IE'],
  // Balkan (nicht Schengen)
  PRN: ['Pristina', 'XK'], SJJ: ['Sarajevo', 'BA'], TZL: ['Tuzla', 'BA'], BNX: ['Banja Luka', 'BA'], OMO: ['Mostar', 'BA'],
  BEG: ['Belgrad', 'RS'], INI: ['Niš', 'RS'], SKP: ['Skopje', 'MK'], OHD: ['Ohrid', 'MK'], TIA: ['Tirana', 'AL'],
  TGD: ['Podgorica', 'ME'], TIV: ['Tivat', 'ME'], KIV: ['Chișinău', 'MD'],
  // Türkei
  IST: ['Istanbul', 'TR'], SAW: ['Istanbul-Sabiha Gökcen', 'TR'], AYT: ['Antalya', 'TR'], ESB: ['Ankara', 'TR'], ADB: ['Izmir', 'TR'],
  DLM: ['Dalaman', 'TR'], BJV: ['Bodrum', 'TR'], GZP: ['Gazipaşa-Alanya', 'TR'], ASR: ['Kayseri', 'TR'], KYA: ['Konya', 'TR'],
  ADA: ['Adana', 'TR'], COV: ['Adana-Çukurova', 'TR'], GZT: ['Gaziantep', 'TR'], HTY: ['Hatay', 'TR'], VAN: ['Van', 'TR'],
  DIY: ['Diyarbakır', 'TR'], MLX: ['Malatya', 'TR'], ERZ: ['Erzurum', 'TR'], EZS: ['Elazığ', 'TR'], SZF: ['Samsun', 'TR'],
  TZX: ['Trabzon', 'TR'], NAV: ['Nevşehir', 'TR'], KSY: ['Kars', 'TR'], MQM: ['Mardin', 'TR'], SFQ: ['Şanlıurfa', 'TR'], GNY: ['Şanlıurfa', 'TR'],
  KCM: ['Kahramanmaraş', 'TR'], ERC: ['Erzincan', 'TR'], VAS: ['Sivas', 'TR'], DNZ: ['Denizli', 'TR'], EDO: ['Edremit', 'TR'], BAL: ['Batman', 'TR'],
  AJI: ['Ağrı', 'TR'], MSR: ['Muş', 'TR'], TEQ: ['Tekirdağ', 'TR'], ONQ: ['Zonguldak', 'TR'], OGU: ['Ordu-Giresun', 'TR'], ISE: ['Isparta', 'TR'],
  // Zypern, Naher Osten, Kaukasus, Osteuropa
  LCA: ['Larnaka', 'CY'], PFO: ['Paphos', 'CY'], ECN: ['Ercan', 'CY'],
  TLV: ['Tel Aviv', 'IL'], AMM: ['Amman', 'JO'], AQJ: ['Akaba', 'JO'], BEY: ['Beirut', 'LB'], DAM: ['Damaskus', 'SY'],
  TBS: ['Tiflis', 'GE'], KUT: ['Kutaissi', 'GE'], BUS: ['Batumi', 'GE'], EVN: ['Eriwan', 'AM'], GYD: ['Baku', 'AZ'],
  KBP: ['Kiew', 'UA'], LWO: ['Lwiw', 'UA'], EBL: ['Erbil', 'IQ'], BGW: ['Bagdad', 'IQ'], IKA: ['Teheran', 'IR'],
  DXB: ['Dubai', 'AE'], DWC: ['Dubai-World Central', 'AE'], AUH: ['Abu Dhabi', 'AE'], DOH: ['Doha', 'QA'], BAH: ['Bahrain', 'BH'],
  RUH: ['Riad', 'SA'], JED: ['Dschidda', 'SA'], MED: ['Medina', 'SA'], KWI: ['Kuwait', 'KW'], MCT: ['Maskat', 'OM'],
  // Afrika
  HRG: ['Hurghada', 'EG'], SSH: ['Scharm El-Scheich', 'EG'], RMF: ['Marsa Alam', 'EG'], CAI: ['Kairo', 'EG'], LXR: ['Luxor', 'EG'], HBE: ['Alexandria', 'EG'], SPX: ['Sphinx/Gizeh', 'EG'],
  NBE: ['Enfidha', 'TN'], MIR: ['Monastir', 'TN'], DJE: ['Djerba', 'TN'], TUN: ['Tunis', 'TN'],
  RAK: ['Marrakesch', 'MA'], AGA: ['Agadir', 'MA'], CMN: ['Casablanca', 'MA'], NDR: ['Nador', 'MA'], TNG: ['Tanger', 'MA'], FEZ: ['Fès', 'MA'], RBA: ['Rabat', 'MA'], OUD: ['Oujda', 'MA'],
  ALG: ['Algier', 'DZ'], SID: ['Sal', 'CV'], BVC: ['Boa Vista', 'CV'], ACC: ['Accra', 'GH'], LOS: ['Lagos', 'NG'], ADD: ['Addis Abeba', 'ET'],
  // Amerika, Asien (selten)
  JFK: ['New York', 'US'], EWR: ['Newark', 'US'], MCO: ['Orlando', 'US'], MIA: ['Miami', 'US'], YYZ: ['Toronto', 'CA'],
  PUJ: ['Punta Cana', 'DO'], CUN: ['Cancún', 'MX'], VRA: ['Varadero', 'CU'], HAV: ['Havanna', 'CU'], MBJ: ['Montego Bay', 'JM'],
  BKK: ['Bangkok', 'TH'], MLE: ['Malé', 'MV'], CMB: ['Colombo', 'LK'], DEL: ['Delhi', 'IN'], BOM: ['Mumbai', 'IN'], PEK: ['Peking', 'CN']
};

export const COUNTRIES = {
  DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz', LI: 'Liechtenstein', ES: 'Spanien', PT: 'Portugal', IT: 'Italien', FR: 'Frankreich',
  NL: 'Niederlande', BE: 'Belgien', LU: 'Luxemburg', DK: 'Dänemark', NO: 'Norwegen', SE: 'Schweden', FI: 'Finnland', IS: 'Island',
  EE: 'Estland', LV: 'Lettland', LT: 'Litauen', PL: 'Polen', CZ: 'Tschechien', SK: 'Slowakei', HU: 'Ungarn', SI: 'Slowenien',
  HR: 'Kroatien', RO: 'Rumänien', BG: 'Bulgarien', GR: 'Griechenland', MT: 'Malta',
  GB: 'Vereinigtes Königreich', IE: 'Irland', CY: 'Zypern', XK: 'Kosovo', BA: 'Bosnien und Herzegowina', RS: 'Serbien',
  MK: 'Nordmazedonien', AL: 'Albanien', ME: 'Montenegro', MD: 'Moldau', UA: 'Ukraine', TR: 'Türkei', GE: 'Georgien', AM: 'Armenien',
  AZ: 'Aserbaidschan', IL: 'Israel', JO: 'Jordanien', LB: 'Libanon', SY: 'Syrien', IQ: 'Irak', IR: 'Iran', AE: 'Vereinigte Arabische Emirate',
  QA: 'Katar', BH: 'Bahrain', SA: 'Saudi-Arabien', KW: 'Kuwait', OM: 'Oman', EG: 'Ägypten', TN: 'Tunesien', MA: 'Marokko', DZ: 'Algerien',
  CV: 'Kap Verde', GH: 'Ghana', NG: 'Nigeria', ET: 'Äthiopien', US: 'USA', CA: 'Kanada', DO: 'Dominikanische Republik', MX: 'Mexiko',
  CU: 'Kuba', JM: 'Jamaika', TH: 'Thailand', MV: 'Malediven', LK: 'Sri Lanka', IN: 'Indien', CN: 'China'
};

// Schengen-Staaten (Bulgarien und Rumänien seit 2025 vollständig)
export const SCHENGEN = new Set(['DE', 'AT', 'CH', 'LI', 'ES', 'PT', 'IT', 'FR', 'NL', 'BE', 'LU', 'DK', 'NO', 'SE', 'FI', 'IS',
  'EE', 'LV', 'LT', 'PL', 'CZ', 'SK', 'HU', 'SI', 'HR', 'RO', 'BG', 'GR', 'MT']);

export const AIRLINES = {
  EW: 'Eurowings', '4U': 'Eurowings', LH: 'Lufthansa', FR: 'Ryanair', RK: 'Ryanair UK', AL: 'Malta Air', OS: 'Austrian Airlines', LX: 'Swiss',
  TK: 'Turkish Airlines', PC: 'Pegasus', XQ: 'SunExpress', VF: 'AJet', SM: 'Air Cairo', MS: 'Egyptair', BA: 'British Airways', LS: 'Jet2.com',
  W6: 'Wizz Air', W4: 'Wizz Air Malta', W9: 'Wizz Air UK', VL: 'City Airlines', U2: 'easyJet', EC: 'easyJet Europe', DS: 'easyJet Schweiz',
  KL: 'KLM', AF: 'Air France', SN: 'Brussels Airlines', A3: 'Aegean', OA: 'Olympic Air', TP: 'TAP Air Portugal', IB: 'Iberia', VY: 'Vueling',
  UX: 'Air Europa', AZ: 'ITA Airways', LO: 'LOT', OK: 'Czech Airlines', JU: 'Air Serbia', FB: 'Bulgaria Air', RO: 'Tarom', OU: 'Croatia Airlines',
  JP: 'Adria', SK: 'SAS', AY: 'Finnair', DY: 'Norwegian', D8: 'Norwegian', BT: 'airBaltic', '6B': 'TUI fly Nordic', X3: 'TUI fly', HV: 'Transavia',
  TO: 'Transavia France', DE: 'Condor', XR: 'Corendon Europe', XC: 'Corendon', '3O': 'Air Arabia Maroc', '3F': 'FlyOne Armenia',
  FH: 'Freebird', KK: 'AtlasGlobal', LY: 'El Al', IZ: 'Arkia', '6H': 'Israir', RJ: 'Royal Jordanian', ME: 'MEA', EK: 'Emirates', QR: 'Qatar Airways',
  EY: 'Etihad', AT: 'Royal Air Maroc', TU: 'Tunisair', BJ: 'Nouvelair', AH: 'Air Algérie', '5F': 'FlyOne', A9: 'Georgian Airways',
  PS: 'Ukraine International', ZB: 'Air Albania', '2B': 'Albawings', ZF: 'Azur Air', BY: 'TUI Airways', E4: 'Enter Air', ENT: 'Enter Air',
  QS: 'Smartwings', '2L': 'Helvetic', BM: 'BMI Regional', CL: 'Lufthansa CityLine', EN: 'Air Dolomiti', WK: 'Edelweiss', GQ: 'Sky Express',
  BV: 'Blue Panorama', NO: 'Neos', V7: 'Volotea', HF: 'Air Côte d’Ivoire', ET: 'Ethiopian', QY: 'European Air Transport'
};

// Frachtflüge auslassen
export const CARGO = new Set(['5X', 'FX', 'QY', 'D0', 'HQ', '3S', 'K4', 'BCS', 'UPS']);

// Rückwärts: Ortsname (normalisiert) → IATA, für Tafeln ohne IATA-Spalte
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
const CITY_INDEX = new Map();
for (const [code, [name]] of Object.entries(AIRPORTS)) {
  if (code.length !== 3) continue;
  const k = norm(name);
  if (!CITY_INDEX.has(k)) CITY_INDEX.set(k, code);
}
// häufige Schreibweisen anderer Tafeln
const ALIASES = {
  'istanbulsabihagokcen': 'SAW', 'istanbulsabiha': 'SAW', 'sabihagokcen': 'SAW', 'istanbulsaw': 'SAW', 'istanbulairport': 'IST',
  'londonstansted': 'STN', 'londongatwick': 'LGW', 'londonheathrow': 'LHR', 'londonluton': 'LTN', 'teneriffasud': 'TFS', 'tenerifesouth': 'TFS',
  'teneriffanord': 'TFN', 'grancanaria': 'LPA', 'laspalmas': 'LPA', 'palma': 'PMI', 'palmademallorca': 'PMI', 'mallorca': 'PMI',
  'romfiumicino': 'FCO', 'romciampino': 'CIA', 'mailandbergamo': 'BGY', 'mailandmalpensa': 'MXP', 'milanbergamo': 'BGY', 'bergamo': 'BGY',
  'wien': 'VIE', 'vienna': 'VIE', 'zurich': 'ZRH', 'munchen': 'MUC', 'munich': 'MUC', 'lissabon': 'LIS', 'lisbon': 'LIS', 'prishtina': 'PRN',
  'pristina': 'PRN', 'skopje': 'SKP', 'scharmelscheich': 'SSH', 'sharmelsheikh': 'SSH', 'marsaalam': 'RMF', 'larnaca': 'LCA', 'larnaka': 'LCA',
  'izmir': 'ADB', 'gazipasa': 'GZP', 'alanya': 'GZP', 'enfidhahammamet': 'NBE', 'enfidha': 'NBE', 'marrakesch': 'RAK', 'marrakech': 'RAK',
  'heraklionkreta': 'HER', 'kreta': 'HER', 'korfu': 'CFU', 'corfu': 'CFU', 'faro': 'FAO', 'malta': 'MLA', 'tiflis': 'TBS', 'tbilisi': 'TBS',
  'kutaisi': 'KUT', 'kutaissi': 'KUT', 'eriwan': 'EVN', 'yerevan': 'EVN', 'belgrad': 'BEG', 'belgrade': 'BEG', 'sofia': 'SOF', 'bukarest': 'OTP',
  'berlinbrandenburg': 'BER', 'leedsbradford': 'LBA', 'kayseri': 'ASR', 'warschau': 'WAW', 'krakau': 'KRK', 'danzig': 'GDN', 'kattowitz': 'KTW'
};
for (const [k, v] of Object.entries(ALIASES)) CITY_INDEX.set(k, v);
export const cityToIata = (city) => {
  const k = norm(city);
  if (!k) return '';
  if (CITY_INDEX.has(k)) return CITY_INDEX.get(k);
  // "Istanbul (SAW)", "London Stansted Airport" usw.
  for (const [name, code] of CITY_INDEX) if (name.length >= 4 && k.startsWith(name)) return code;
  return '';
};
export const normCity = norm;
