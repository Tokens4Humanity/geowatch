// Paths describe shareable views. Each entry answers a different map question.
export const countries = {
  br: {
    name: "Brasil",
    lang: "pt-BR",
    title: "Mapa do Brasil com queimadas, rios e falta de energia",
    intro:
      "Consulte chuvas, focos de calor, nível dos rios e interrupções de energia no Brasil. Busque seu município e veja quando cada medição foi feita.",
    states:
      "RO Rondônia|AC Acre|AM Amazonas|RR Roraima|PA Pará|AP Amapá|TO Tocantins|MA Maranhão|PI Piauí|CE Ceará|RN Rio Grande do Norte|PB Paraíba|PE Pernambuco|AL Alagoas|SE Sergipe|BA Bahia|MG Minas Gerais|ES Espírito Santo|RJ Rio de Janeiro|SP São Paulo|PR Paraná|SC Santa Catarina|RS Rio Grande do Sul|MS Mato Grosso do Sul|MT Mato Grosso|GO Goiás|DF Distrito Federal",
    kinds: {
      hydro: "Hidrelétricas",
      wind: "Usinas eólicas",
      solar: "Usinas solares",
      thermal: "Termelétricas",
      nuclear: "Usinas nucleares",
    },
    layers: {
      fire: [
        "wildfires",
        "Queimadas e focos de calor",
        "Veja os focos de calor detectados por satélite nas últimas 24 horas no Brasil. Aproxime o mapa para conferir o local e o horário da detecção pelo INPE.",
        "Vários pontos podem representar o mesmo incêndio. A distância entre eles não indica o tamanho da área queimada.",
      ],
      river: [
        "river-levels",
        "Nível dos rios e risco de enchentes",
        "Acompanhe as estações fluviais do Brasil. Compare a última leitura com as cotas de atenção e inundação disponíveis em cada ponto.",
        "A altura é medida em relação à referência de cada estação. Para comparar cidades, consulte os limites locais e a evolução do nível.",
      ],
      power: [
        "power-outages",
        "Falta de energia e apagões",
        "Consulte o mapa de falta de energia no Brasil por município e distribuidora. Confira o número de clientes afetados e o horário da atualização.",
        "Um total municipal pode incluir interrupções em bairros distantes. A área destacada é uma estimativa. Consulte a distribuidora para confirmar seu endereço.",
      ],
      alert: [
        "public-alerts",
        "Alertas da Defesa Civil",
        "Localize os alertas públicos da Defesa Civil no Brasil e consulte os municípios mencionados, a validade e as informações do órgão emissor.",
        "Confira o horário de encerramento e as orientações originais em cada aviso. Nem todos os comunicados têm uma área delimitada.",
      ],
      rain: [
        "rainfall",
        "Chuva acumulada por município",
        "Consulte os pluviômetros do Brasil e compare a chuva acumulada na última hora e nas últimas três horas perto da sua cidade.",
        "As gotas indicam chuva medida na última hora. O acumulado pode variar entre bairros. Confira também a estação fluvial mais próxima.",
      ],
    },
    overlays: {
      weather: [
        "satellite-clouds",
        "Nuvens por satélite",
        "Veja a cobertura de nuvens sobre o Brasil em imagens de satélite. Compare os horários disponíveis com os dados dos pluviômetros.",
        "A imagem mostra onde há nuvens. Para saber quanto choveu no solo, abra o mapa de chuva acumulada.",
      ],
      risk: [
        "geological-risk",
        "Áreas de risco geológico",
        "Explore setores mapeados com risco de deslizamento ou inundação no Brasil. Aproxime o mapa para examinar os limites de cada setor.",
        "O levantamento descreve a suscetibilidade do local. Confira os avisos da Defesa Civil para acompanhar ocorrências recentes.",
      ],
      inmet: [
        "weather-warnings",
        "Avisos meteorológicos",
        "Consulte os avisos meteorológicos do Brasil no mapa. Compare a área prevista pelo Instituto Nacional de Meteorologia com a sua localização.",
        "A área de um aviso pode abranger muitos municípios. Verifique a validade e o fenômeno descrito antes de interpretar o mapa.",
      ],
      smoke: [
        "smoke",
        "Fumaça e partículas por satélite",
        "Veja a distribuição de aerossóis sobre o Brasil nas imagens de satélite e compare com os focos de queimadas registrados na região.",
        "A medida inclui poeira e poluição em toda a coluna de ar. Nuvens podem impedir a leitura. A imagem não mede a qualidade do ar ao nível da rua.",
      ],
      dams: [
        "mining-dams",
        "Barragens de mineração em alerta",
        "Veja no mapa as barragens de mineração do Brasil que a Agência Nacional de Mineração lista em nível de alerta ou de emergência.",
        "O mapa usa uma cópia datada e o nível pode ter mudado. Uma barragem fora da lista não é necessariamente segura. Em emergência, siga as sirenes e a Defesa Civil (199).",
      ],
      loss: [
        "water-loss",
        "Perda de água na Grande Vitória e no Grande ABC",
        "Compare a perda de água em 2025 nas sete cidades da Grande Vitória e nas sete do Grande ABC, com duas porcentagens lado a lado: sobre a água que entra e sobre a água que fica na cidade.",
        "Uma cidade que repassa água à vizinha pode parecer eficiente no índice oficial. Os volumes são anuais e informados pelas companhias (Cesan, Sabesp e SAESA) ao governo federal. Serra fica fora do ranking porque ali a Cesan informa mais água produzida do que tratada, e a diferença pode estar contada como perda.",
      ],
      waves: [
        "coastal-waves",
        "Ondas no litoral brasileiro",
        "Explore a altura prevista das ondas na costa do Brasil. Mova o mapa até o litoral e confira a data e o período da previsão.",
        "A previsão representa o mar em uma área ampla. As condições de uma praia dependem também da profundidade e do relevo local.",
      ],
    },
  },
  usa: {
    name: "United States",
    lang: "en-US",
    title: "United States outage, wildfire and river map",
    intro:
      "Check power outages, wildfire perimeters, tornado warnings, earthquakes and river gauges across the United States. Search a city to see nearby reports.",
    states:
      "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming",
    kinds: {
      wind: "Wind farms and turbines",
      gas: "Natural gas power plants",
      coal: "Coal power plants",
      thermal: "Other thermal power plants",
      nuclear: "Nuclear power plants",
    },
    layers: {
      fire: [
        "wildfires",
        "Wildfires and fire perimeters",
        "Find wildfire incidents across the United States and explore mapped fire perimeters from the National Interagency Fire Center when available.",
        "A fire can spread far beyond its starting point. Compare the incident update with the perimeter date. An older outline may miss recent growth.",
      ],
      river: [
        "river-levels",
        "River levels and flood stages",
        "Explore US river gauges and flood stages. Compare observed levels with local flood thresholds and the official NWS forecast where NOAA has one.",
        "Each gauge has its own reference height. Compare a reading against that station’s flood stages before comparing rivers. A forecast is not a warning, and a missing one is not an all-clear.",
      ],
      power: [
        "power-outages",
        "Power outage map by county",
        "Find reported power outages across the United States. Compare affected customer counts by county and check which utilities reported interruptions.",
        "A county total cannot identify a particular street. Check the report time and provider coverage before interpreting the estimated map area.",
      ],
      alert: [
        "public-alerts",
        "Public weather alerts",
        "Explore National Weather Service alerts across the United States. Check affected areas, warning times and the original bulletin for your region.",
        "Some notices cover whole counties. Open a warning to read its geographic scope and expiration time. Tornadoes have a separate map.",
      ],
      tornado: [
        "tornadoes",
        "Tornado watches and warnings",
        "See tornado watches and warnings on the US map. Select a National Weather Service bulletin to check its area and expiration time.",
        "County notices and warnings with a defined polygon have different geographic precision. A marker represents a bulletin, not a confirmed touchdown.",
      ],
      quake: [
        "earthquakes",
        "Earthquakes in the last 24 hours",
        "See magnitude 2.5 and larger earthquakes reported by the US Geological Survey in the United States over the last 24 hours. Inspect depth and event time.",
        "Marker size reflects magnitude. The epicenter shows the reported origin of the earthquake. Local shaking depends on distance, depth and ground conditions.",
      ],
    },
    overlays: {
      weather: [
        "weather-radar",
        "Weather radar",
        "Track precipitation across the United States using the weather radar overlay. Compare radar imagery with river observations and active weather warnings.",
        "Radar measures echoes above the ground. Use a river gauge to see how a watershed actually responds to rainfall.",
      ],
      flood: [
        "pocomoke-flood-model",
        "Pocomoke River flood model near Willards",
        "Explore the experimental five-day flood model near Willards, Maryland. Compare the mapped estimate with observed Pocomoke River levels at WLRM2.",
        "The NOAA National Water Model estimates the maximum area water may reach over five days. The outline marks this pilot’s limits. Flooding can extend beyond it. Follow official National Weather Service warnings.",
      ],
      waves: [
        "coastal-waves",
        "Coastal wave forecast",
        "Explore forecast wave heights along US coasts. Zoom to a coastal area and check the forecast time before comparing offshore conditions.",
        "A model cell covers a wider area than a surf break. Conditions at the beach can vary with water depth and the shape of the shoreline.",
      ],
    },
  },
};
export const voltages = [
  ["600-kv-and-up", "600–800 kV", "600+ kV"],
  ["500-kv", "500–525 kV", "500–599 kV"],
  ["345-kv", "345–440 kV", "345–499 kV"],
  ["230-kv", "230 kV", "230–344 kV"],
  ["100-229-kv", "100–229 kV", "100–229 kV"],
  ["69-99-kv", "69–99 kV", "69–99 kV"],
];
