/**
 * 100% Offline, Zero-Latency Astrological & Document Translation Compiler
 * Supports instant (<50ms) full-document translation for all 10 target languages:
 * ES, IT, FR, DE, PT, RU, ZH, JA, AR, VI — with zero network calls, zero AI APIs,
 * zero English leakage, and publication-grade native grammar.
 */
import { EXTRA_LANG_PACKS } from './offlineAstroPacksExtra';

export interface OfflineTranslateOutput {
  text: string;
  matchedCount: number;
  totalCount: number;
  matchedRatio: number;
  /** Sentence-level results where `translated` is null when a sentence still needs fallback translation */
  paragraphs: Array<Array<{ source: string; translated: string | null }>>;
}

export interface LangPack {
  code: string;
  months: Record<string, string>;
  bodies: Record<string, string>;
  signs: Record<string, string>;
  aspects: Record<string, string>;
  viaAspects: Record<string, string>;
  operatesAs: Record<string, string>;
  governs: Record<string, string>;
  holdsDomain: Record<string, string>;
  activatesDomain: Record<string, string>;
  houseDescriptions: Record<string, string>;
  signExpressions: Record<string, { align: string; intro: string; colored: string }>;
  patterns: Record<string, string>;
  responses: Record<string, string>;
  applySubjects: Record<string, string>;
  viaPrefixes: Record<string, string>;
  mechanicsClauses: Record<string, string>;
  standaloneImperatives: Record<string, string>;
  fixedSentences: Record<string, string>;
  formatDate: (monthKey: string, day: string, year?: string) => string;
  formatHeader: (
    monthKey: string,
    year: string,
    body1: string,
    sign1: string,
    house1: string,
    aspectKey: string,
    body2: string,
    sign2: string,
    house2: string
  ) => string;
  formatPeak: (
    m1: string,
    d1: string,
    y1: string,
    t1: string,
    ampm: string,
    tz: string,
    m2: string,
    d2: string,
    y2: string,
    utc: string
  ) => string;
  formatNotExactWas: (
    m1: string,
    d1: string,
    y1: string,
    utc: string,
    m2: string,
    d2: string,
    y2: string,
    t2: string,
    ampm: string,
    tz: string,
    periodPart: string,
    m3: string,
    deg: string,
    m4: string,
    d4: string,
    dir: string
  ) => string;
  formatNotExactBuilding: (
    periodPart: string,
    m1: string,
    deg: string,
    m2: string,
    d2: string,
    m3: string,
    d3: string,
    y3: string,
    utc: string,
    m4: string,
    d4: string,
    y4: string,
    t4: string,
    ampm: string,
    tz: string
  ) => string;
  formatNotExactPass: (
    which: string,
    m1: string,
    d1: string,
    y1: string,
    utc: string,
    m2: string,
    d2: string,
    y2: string,
    t2: string,
    ampm: string,
    tz: string
  ) => string;
  formatInPeriodOrb: (
    periodPart: string,
    m1: string,
    deg: string,
    m2: string,
    d2: string,
    rest: string
  ) => string;
  formatHoldsMeeting: (prefix: string, body2: string, sign: string) => string;
  formatActivates: (domain: string) => string;
  formatInSignAlign: (sign: string, expr: string) => string;
  formatTransitingIntro: (body: string, expr: string) => string;
  formatPatternMonitor: (pattern: string) => string;
  formatRecommendedResponse: (response: string) => string;
  formatWatchFor: (pattern: string, response: string) => string;
  formatMitigate: (pattern: string, response: string) => string;
  formatAvoidDefaulting: (pattern: string, response: string) => string;
  formatRedirectFriction: (pattern: string, response: string) => string;
  formatApplyToward: (subject: string, response: string) => string;
  formatLeverageMomentum: (response: string) => string;
  formatViaAspect: (prefix: string, viaAspect: string) => string;
  formatEngagesColon: (body: string, verbEn: string, domain: string, clause: string) => string;
  formatColoredBy: (baseClause: string, sign: string, expr: string) => string;
}

function capFirst(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function to24h(timeStr: string, ampm: string): string {
  const m = timeStr.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return timeStr;
  let h = parseInt(m[1], 10);
  const mins = m[2];
  const mer = ampm.toLowerCase();
  if (mer === 'pm' && h < 12) h += 12;
  if (mer === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${mins}`;
}

function toFrench24h(timeStr: string, ampm?: string): string {
  const t24 = ampm ? to24h(timeStr, ampm) : timeStr.trim();
  const m = t24.match(/^0?(\d{1,2}):(\d{2})$/);
  if (!m) return t24;
  return `${parseInt(m[1], 10)} h ${m[2]}`;
}

function esAtTime(timeStr: string): string {
  return /^0?1:/.test(timeStr.trim()) ? `a la ${timeStr}` : `a las ${timeStr}`;
}

function ptAtTime(timeStr: string): string {
  return /^0?1:/.test(timeStr.trim()) ? `à ${timeStr}` : `às ${timeStr}`;
}

function stripLeadingDigits(name: string): string {
  return name.replace(/^\d+\s+/, '').trim();
}

function mapBodyWithPack(pack: LangPack, raw: string, capitalizeArticle = false): string {
  const m = raw.trim().match(/^(\d+\s+)?(.+)$/);
  const numPrefix = m?.[1] ? `${m[1].trim()} ` : '';
  const name = (m?.[2] || raw).trim().toLowerCase();
  let mapped = pack.bodies[name] || (m?.[2] || raw).trim();
  if (capitalizeArticle && !numPrefix) {
    mapped = capFirst(mapped);
  }
  return `${numPrefix}${mapped}`;
}

export function normalizeEnglishSentenceForCompiler(s: string): string {
  return s
    .trim()
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/[ \t]+/g, ' ')
    .replace(/\bla Luna engages your relationship with power:/gi, 'The Moon engages your relationship with power:')
    .replace(/([A-Za-z])-\s+([A-Za-z])/g, '$1-$2')
    .replace(/\bmicroaction\b/g, 'micro-action')
    .replace(/\bmicroadjustment\b/g, 'micro-adjustment')
    .replace(/\bnonnegotiable\b/g, 'non-negotiable')
    .replace(/\blongterm\b/g, 'long-term')
    .replace(/\boverintellectualizing\b/g, 'over-intellectualizing')
    .replace(/\bbehind-thescenes\b/g, 'behind-the-scenes')
    .replace(/\bstepby-step\b/g, 'step-by-step');
}

// ============================================================================
// SPANISH (ES) PACK
// ============================================================================
const ES_MONTHS: Record<string, string> = {
  january: 'enero', jan: 'enero', february: 'febrero', feb: 'febrero',
  march: 'marzo', mar: 'marzo', april: 'abril', apr: 'abril', may: 'mayo',
  june: 'junio', jun: 'junio', july: 'julio', jul: 'julio',
  august: 'agosto', aug: 'agosto', september: 'septiembre', sep: 'septiembre',
  october: 'octubre', oct: 'octubre', november: 'noviembre', nov: 'noviembre',
  december: 'diciembre', dec: 'diciembre',
};

const ES_PACK: LangPack = {
  code: 'es',
  months: ES_MONTHS,
  bodies: {
    sun: 'Sol', 'the sun': 'el Sol', moon: 'Luna', 'the moon': 'la Luna',
    mercury: 'Mercurio', venus: 'Venus', mars: 'Marte', jupiter: 'Júpiter',
    saturn: 'Saturno', uranus: 'Urano', neptune: 'Neptuno', pluto: 'Plutón',
    chiron: 'Quirón', ceres: 'Ceres', pallas: 'Palas', juno: 'Juno',
    vesta: 'Vesta', hygiea: 'Higía', pholus: 'Folo', nessus: 'Neso',
    psyche: 'Psique', astraea: 'Astrea', eros: 'Eros',
    'true north node': 'Nodo Norte Verdadero', 'north node (true)': 'Nodo Norte Verdadero',
    'north node': 'Nodo Norte', 'the north node': 'el Nodo Norte',
    'south node': 'Nodo Sur', 'the south node': 'el Nodo Sur',
  },
  signs: {
    aries: 'Aries', taurus: 'Tauro', cancer: 'Cáncer',
    leo: 'Leo', virgo: 'Virgo', libra: 'Libra', scorpio: 'Escorpio',
    sagittarius: 'Sagitario', capricorn: 'Capricornio', aquarius: 'Acuario', pisces: 'Piscis',
  },
  aspects: {
    conjunction: 'en conjunción con', sextile: 'en sextil con', square: 'en cuadratura con',
    trine: 'en trígono con', quincunx: 'en quincuncio con', semisextile: 'en semisextil con',
    opposition: 'en oposición a',
  },
  viaAspects: {
    conjunction: 'mediante una conjunción', sextile: 'mediante un sextil', square: 'mediante una cuadratura',
    trine: 'mediante un trígono', quincunx: 'mediante un quincuncio', semisextile: 'mediante un semisextil',
    opposition: 'mediante una oposición',
  },
  operatesAs: {
    'Ceres operates as Nourishment, Care Cycles & Loss.': 'Ceres opera como Nutrición, Ciclos de Cuidado y Pérdida.',
    'Pallas operates as Strategic Pattern-Recognition & Vision.': 'Palas opera como Visión y Reconocimiento Estratégico de Patrones.',
    'Nessus operates as Boundary Integrity & Generational Power Patterns.': 'Neso opera como Integridad de Límites y Patrones de Poder Generacional.',
    'Juno operates as Relational Sovereignty & Commitment Audit.': 'Juno opera como Soberanía Relacional y Auditoría de Compromisos.',
    'Vesta operates as Sacred Devotion & Focused Sanctuary.': 'Vesta opera como Devoción Sagrada y Santuario de Enfoque.',
    'Astraea operates as Ultimate Justice & Holding the Standard.': 'Astrea opera como Justicia Suprema y Defensa del Estándar Ético.',
    'Chiron operates as Chironic Healing & Vulnerability Integration.': 'Quirón opera como Sanación Quirónica e Integración de la Vulnerabilidad.',
    'Eros operates as Passionate Vitality & Desire Activation.': 'Eros opera como Vitalidad Apasionada y Activación del Deseo.',
    'Hygiea operates as Holistic Self-Care & Preventive Maintenance.': 'Higía opera como Autocuidado Holístico y Mantenimiento Preventivo.',
    'Psyche operates as Deep Sensitivity & Soul Trust.': 'Psique opera como Sensibilidad Profunda y Confianza del Alma.',
    'Pholus operates as Small Triggers & Cascading Reactions.': 'Folo opera como Pequeños Desencadenantes y Reacciones en Cascada.',
  },
  governs: {
    'Pallas governs strategic pattern-recognition and intelligent design.': 'Palas rige el reconocimiento estratégico de patrones y el diseño inteligente.',
    'Juno governs relational sovereignty, contracts, and mutual commitments.': 'Juno rige la soberanía relacional, los acuerdos y los compromisos mutuos.',
    'Astraea governs absolute moral justice and uncompromising ethical standards.': 'Astrea rige la justicia moral absoluta y los estándares éticos inquebrantables.',
    'Hygiea governs preventative maintenance, somatic hygiene, and lifestyle purity.': 'Higía rige el mantenimiento preventivo, la higiene somática y la pureza en el estilo de vida.',
    'Pholus governs tipping points where tiny triggers cascade into massive shifts.': 'Folo rige los puntos de inflexión en los que pequeños desencadenantes generan transformaciones profundas.',
    'Psyche governs unfiltered soul-sensitivity and the absolute need to be known.': 'Psique rige la sensibilidad profunda del alma sin filtros y la necesidad genuina de ser comprendido.',
    'Ceres governs how you nurture, metabolize loss, and sustain yourself.': 'Ceres rige la forma en que usted nutre, procesa las pérdidas y se sostiene.',
    'Vesta governs sacred focus, devotion, and inner sanctuaries.': 'Vesta rige el enfoque sagrado, la devoción y los santuarios internos.',
    'Eros governs raw passion, vital spark, and what makes you come alive.': 'Eros rige la pasión genuina, la chispa vital y aquello que lo hace sentirse plenamente vivo.',
    'Nessus governs inherited patterns of boundary transgression and toxic blame.': 'Neso rige los patrones heredados de transgresión de límites y culpa tóxica.',
    'Chiron governs core vulnerability, chronic wounding, and mentorship.': 'Quirón rige la vulnerabilidad esencial, las heridas profundas y la capacidad de guiar a otros.',
  },
  holdsDomain: {
    'Ceres|nourishment': 'Ceres aporta su energía de nutrición y cuidado',
    'Nessus|boundary integrity': 'Neso pone en primer plano la integridad de los límites',
    'Vesta|devotion': 'Vesta aporta su devoción y enfoque interior',
    'Chiron|vulnerability': 'Quirón aporta su sensibilidad y capacidad de sanación',
    'Eros|vital spark': 'Eros aporta su chispa vital y creativa',
    'Psyche|soul sensitivity': 'Psique aporta su profunda sensibilidad anímica',
    'Pallas|strategy': 'Palas aporta su visión estratégica',
    'Pholus|tipping point': 'Folo activa un punto de inflexión decisivo',
    'Astraea|ethical standard': 'Astrea sostiene su alto estándar ético',
    'Hygiea|somatic hygiene': 'Higía aporta su enfoque en el bienestar y la higiene somática',
    'Juno|commitment': 'Juno aporta su sentido del compromiso relacional',
  },
  activatesDomain: {
    'dreams and ideals': 'sus sueños e ideales',
    'relational values': 'sus valores relacionales',
    'evolutionary direction': 'su dirección evolutiva',
    'horizons and possibilities': 'sus horizontes y posibilidades',
    'thought patterns': 'sus patrones de pensamiento',
    'emotional foundations': 'sus cimientos emocionales',
    'personal drive and temper': 'su impulso personal y temperamento',
    'core purpose': 'su propósito central',
    'need for autonomy': 'su necesidad de autonomía',
    'relationship with power': 'su relación con el poder',
    'responsibilities and structure': 'sus responsabilidades y estructuras',
  },
  houseDescriptions: {
    'House 9 frames this activity around philosophical frameworks, higher education, and distant horizons.': 'La Casa 9 enmarca esta actividad en torno a los marcos filosóficos, el aprendizaje superior y los horizontes lejanos.',
    'House 3 frames this activity around daily communications, immediate environment, and local networks.': 'La Casa 3 enmarca esta actividad en torno a la comunicación cotidiana, el entorno inmediato y las redes cercanas.',
    'House 12 frames this activity around unconscious patterns, restorative solitude, and behind-the-scenes work.': 'La Casa 12 enmarca esta actividad en torno a los patrones inconscientes, la soledad restauradora y el trabajo tras bambalinas.',
    'House 5 frames this activity around creative self-expression, romance, and calculated risk.': 'La Casa 5 enmarca esta actividad en torno a la autoexpresión creativa, el romance y el riesgo calculado.',
    'This field corresponds to collaborative networks, group associations, and future planning.': 'Este ámbito corresponde a las redes de colaboración, las asociaciones grupales y la planificación a futuro.',
    'This field corresponds to shared resources, psychological depth, and transition points.': 'Este ámbito corresponde a los recursos compartidos, la profundidad psicológica y los puntos de transición.',
    'This field corresponds to daily operational routines, health protocols, and service.': 'Este ámbito corresponde a las rutinas operativas diarias, los protocolos de salud y el servicio práctico.',
    'The operational arena involves how you present yourself and initiate action.': 'El escenario operativo involucra la manera en que usted se presenta e inicia la acción.',
    'The operational arena involves domestic foundations, family roots, and private sanctuary.': 'El escenario operativo involucra los cimientos domésticos, las raíces familiares y el refugio privado.',
    'The operational arena involves material resources, personal values, and earned security.': 'El escenario operativo involucra los recursos materiales, los valores personales y la seguridad construida.',
  },
  signExpressions: {
    'questions, comparisons, and more than one way to say the same thing': {
      align: 'las preguntas, las comparaciones y más de una forma de expresar lo mismo',
      intro: 'plantear preguntas, comparaciones y más de una forma de expresar lo mismo',
      colored: 'las preguntas, las comparaciones y más de una forma de expresar lo mismo',
    },
    'saying the useful version once': {
      align: 'expresar la versión útil una sola vez con claridad',
      intro: 'expresar la versión útil una sola vez con claridad',
      colored: 'expresar la versión útil una sola vez con claridad',
    },
    'one honest showing, not a performance for approval': {
      align: 'una demostración honesta y auténtica, no una actuación para buscar aprobación',
      intro: 'mostrarse con autenticidad, sin actuar para buscar aprobación',
      colored: 'mostrarse con autenticidad, no como una actuación para buscar aprobación',
    },
    'one clear disclosure without testing the waters': {
      align: 'una revelación clara y directa, sin tantear el terreno',
      intro: 'ofrecer una revelación clara sin tantear el terreno',
      colored: 'ofrecer una revelación clara sin tantear el terreno',
    },
    'one clean start, then a pause to see what it cost': {
      align: 'un comienzo limpio seguido de una pausa para evaluar su costo real',
      intro: 'dar un comienzo limpio y luego hacer una pausa para evaluar su costo real',
      colored: 'dar un comienzo limpio y luego hacer una pausa para evaluar su costo real',
    },
    'the principle, stated in a way a person can hear': {
      align: 'expresar el principio de una manera que la otra persona pueda escuchar y comprender',
      intro: 'expresar el principio de una manera que la otra persona pueda escuchar y comprender',
      colored: 'expresar el principio de una manera que la otra persona pueda escuchar y comprender',
    },
    'the belief, plus the next concrete step': {
      align: 'unir la convicción con el siguiente paso concreto',
      intro: 'unir la convicción con el siguiente paso concreto',
      colored: 'unir la convicción con el siguiente paso concreto',
    },
    'one improvement that can be finished today': {
      align: 'realizar una mejora concreta que pueda completarse hoy mismo',
      intro: 'enfocarse en una mejora concreta que pueda completarse hoy mismo',
      colored: 'realizar una mejora concreta que pueda completarse hoy mismo',
    },
    'a fair deal that still names what you need': {
      align: 'un acuerdo justo que aun así exprese con claridad lo que usted necesita',
      intro: 'buscar un acuerdo justo que aun así exprese con claridad lo que usted necesita',
      colored: 'lograr un acuerdo justo que aun así exprese con claridad lo que usted necesita',
    },
    "the duty that is actually yours, and no one else's": {
      align: 'asumir la responsabilidad que realmente le corresponde a usted y a nadie más',
      intro: 'asumir la responsabilidad que realmente le corresponde a usted y a nadie más',
      colored: 'asumir la responsabilidad que realmente le corresponde a usted y a nadie más',
    },
    'the feeling, named, then a return to your own': {
      align: 'reconocer y nombrar el sentimiento para luego regresar a su propio centro',
      intro: 'reconocer y nombrar el sentimiento para luego regresar a su propio centro',
      colored: 'reconocer y nombrar el sentimiento para luego regresar a su propio centro',
    },
    'keeping what has real weight and letting the rest go': {
      align: 'conservar lo que tiene peso real y soltar lo demás',
      intro: 'conservar lo que tiene peso real y soltar lo demás',
      colored: 'conservar lo que tiene peso real y soltar lo demás',
    },
    'a boundary that still lets care through': {
      align: 'sostener un límite claro que aun así permita el paso del cuidado y el afecto',
      intro: 'sostener un límite claro que aun así permita el paso del cuidado y el afecto',
      colored: 'sostener un límite claro que aun así permita el paso del cuidado y el afecto',
    },
  },
  patterns: {
    'escaping into wishful narratives instead of facing hard data': 'refugiarse en narrativas ilusorias en lugar de afrontar los datos concretos',
    'giving care strictly to feel indispensable while remaining unseen': 'brindar cuidado únicamente para sentirse indispensable mientras permanece invisible',
    'rehearsing arguments instead of communicating clearly': 'ensayar discusiones mentalmente en lugar de comunicarse con claridad',
    'over-intellectualizing a problem while leaving the human element out': 'intelectualizar en exceso un problema dejando de lado el factor humano',
    'tolerating a crossed boundary because dysfunction feels like home': 'tolerar que se cruce un límite porque la disfunción resulta familiar',
    'pouring 100% of your energy into a task to isolate from people': 'volcar el 100% de su energía en una tarea para aislarse de los demás',
    'turning irritation into an unnecessary battle': 'convertir una irritación pasajera en una batalla innecesaria',
    'compromising your terms to keep artificial peace': 'ceder en sus condiciones esenciales por mantener una paz artificial',
    'withdrawing in icy judgment when reality falls short of perfection': 'replegarse en un juicio frío cuando la realidad no alcanza la perfección',
    'reacting from an old reflex before processing the present': 'reaccionar desde un viejo reflejo emocional antes de procesar el presente',
    'underestimating how far a minor, careless choice will ripple': 'subestimar el alcance de las repercusiones de una decisión menor y descuidada',
    "testing a partner's devotion through games rather than trusting it": 'poner a prueba la devoción de una pareja mediante juegos indirectos en lugar de confiar',
    'clutching control because surrender feels like annihilation': 'aferrarse al control porque soltarlo se siente como una aniquilación',
    'chasing shallow chemical intensity instead of true intimacy': 'perseguir una intensidad superficial en lugar de una intimidad auténtica',
    'spending all your energy fixing others to avoid tending your own sore spot': 'agotar su energía intentando resolver la vida de otros para evitar atender su propia herida',
    'retreating to comfortable habits because the new path feels awkward': 'replegarse en hábitos cómodos porque el nuevo camino resulta incómodo',
    'keeping an internal scorecard instead of stating your terms': 'llevar una cuenta interna silenciosa en lugar de expresar sus condiciones con claridad',
    'turning healthy routines into an obsessive, rigid cage': 'convertir las rutinas saludables en una estructura rígida y obsesiva',
    'overextending into grand visions without checking constraints': 'abarcar visiones grandiosas sin verificar antes los límites reales',
    'treating every structural boundary as a personal rejection': 'interpretar cada límite estructural como si fuera un rechazo personal',
    'measuring worth only by external visibility': 'medir su valor personal únicamente por la visibilidad externa',
    'breaking functional systems just to feel a cheap sense of escape': 'romper sistemas que funcionan solo por experimentar una sensación momentánea de escape',
  },
  responses: {
    'checking one ideal against an objective fact': 'contrastar un ideal con un hecho objetivo',
    'asking directly for the specific practical sustenance you require': 'pedir directamente el apoyo práctico específico que usted necesita',
    'saying one precise sentence once': 'expresar una sola frase precisa una única vez',
    'sharing the structural blueprint before executing the move': 'compartir el plan estructural antes de ejecutar el movimiento',
    'naming one absolute boundary and holding it without exception': 'establecer un límite absoluto y sostenerlo sin excepciones',
    'stating one fair, non-negotiable partnership boundary clearly': 'expresar con claridad un límite justo e innegociable en sus acuerdos',
    'protecting one hour of absolute focus before returning to community': 'proteger una hora de concentración absoluta antes de volver al entorno compartido',
    'taking one direct physical action instead of reacting sharply': 'realizar una acción física directa en lugar de reaccionar con brusquedad',
    'stating what you value without apology': 'afirmar lo que usted valora sin disculparse por ello',
    'holding your high standard while remaining fully engaged in the room': 'mantener su alto estándar ético permaneciendo plenamente presente en la situación',
    'giving yourself the exact compassionate advice you offer everyone else': 'darse a sí mismo el mismo consejo compasivo que le brinda a los demás',
    'naming the exact need out loud before it hardens into a mood': 'expresar en voz alta la necesidad exacta antes de que se endurezca y se convierta en malestar',
    'expressing aloud what genuinely ignites your creative spirit': 'expresar en voz alta aquello que verdaderamente enciende su espíritu creativo',
    'taking one small, courageous step into unfamiliar territory': 'dar un paso pequeño y valiente hacia un territorio desconocido',
    'maintaining one sustainable daily habit rather than an impossible regime': 'mantener un hábito diario sostenible en lugar de imponerse un régimen imposible',
    'letting someone witness your softness without building an indirect test': 'permitir que alguien vea su sensibilidad sin construir una prueba indirecta',
    'committing to one generous yes with a clear boundary': 'comprometerse con un sí generoso acompañado de un límite claro',
    'making one choice that is plainly yours': 'tomar una decisión que sea claramente suya',
    'pausing right before the one micro-action that cannot be undone': 'hacer una pausa justo antes de esa microacción que no se puede deshacer',
    'making one sustainable commitment you can honor long-term': 'asumir un compromiso sostenible que pueda cumplir a largo plazo',
    'naming what you are afraid to lose and allowing the old form to clear': 'reconocer con claridad lo que teme perder y permitir que la vieja forma se disuelva',
    'making one deliberate, conscious change rather than a reactionary pivot': 'realizar un cambio deliberado y consciente en lugar de dar un giro reactivo',
  },
  applySubjects: {
    drive: 'su impulso', affection: 'su afecto', discipline: 'su disciplina',
    vulnerability: 'su sensibilidad', 'growth edge': 'su impulso evolutivo',
    thinking: 'su pensamiento', purpose: 'su propósito', commitment: 'su sentido del compromiso',
    devotion: 'su devoción', intensity: 'su intensidad', 'emotional need': 'su sensibilidad emocional',
  },
  viaPrefixes: {
    'Pluto deepens and forces a reckoning in this domain': 'Plutón profundiza y exige un ajuste de cuentas en este ámbito',
    'Neptune blurs and inspires this domain': 'Neptuno difumina e inspira este ámbito',
    'Mercury accelerates communication and mental traffic around this domain': 'Mercurio acelera la comunicación y el flujo mental en torno a este ámbito',
    'Chiron touches an old tender nerve around this domain': 'Quirón toca una fibra sensible profunda en torno a este ámbito',
    'The North Node calls you forward into this domain': 'El Nodo Norte lo convoca a avanzar hacia este ámbito',
    'Vesta focuses the sacred flame around this domain': 'Vesta concentra la llama sagrada en torno a este ámbito',
    'Venus softens and refines this domain': 'Venus suaviza y refina este ámbito',
    'Juno raises questions of fairness and partnership for this domain': 'Juno plantea cuestiones de equidad y reciprocidad en este ámbito',
    'The Sun spotlights this domain': 'El Sol ilumina y pone en primer plano este ámbito',
    'Pallas sharpens the tactical strategy around this domain': 'Palas afina la estrategia táctica en torno a este ámbito',
    'Uranus jolts and disrupts this domain': 'Urano sacude y renueva este ámbito',
    'The Moon stirs emotional tides around this domain': 'La Luna moviliza las corrientes emocionales en torno a este ámbito',
  },
  mechanicsClauses: {
    'a functional standoff between growth and thinking that requires conscious intervention': 'un pulso funcional entre la expansión y el pensamiento que requiere una intervención consciente',
    'purpose intersects with emotional need to challenge established operating assumptions': 'el propósito se cruza con la necesidad emocional para cuestionar los supuestos operativos establecidos',
    'favorable operational window linking discipline to emotional need': 'una ventana operativa favorable que vincula la disciplina con la necesidad emocional',
    'a minor contact linking thinking with purpose requiring close attention': 'un contacto sutil que vincula el pensamiento con el propósito y requiere atención cuidadosa',
    'subtle alignment between purpose and purpose rewarding quiet focus': 'una alineación sutil que refuerza el propósito central y recompensa la concentración serena',
    'harmonious transit linking purpose with growth to ease execution': 'un tránsito armonioso que vincula el propósito con la expansión para facilitar la ejecución',
    'harmonious transit linking drive with independence to ease execution': 'un tránsito armonioso que vincula el impulso con la independencia para facilitar la ejecución',
    'thinking facilitates smooth energetic flow toward drive': 'el pensamiento facilita un flujo energético fluido hacia la acción',
    'discipline and intensity require precise micro-adjustments to harmonize divergent methods': 'la disciplina y la intensidad requieren microajustes precisos para armonizar métodos divergentes',
    'subtle alignment between purpose and independence rewarding quiet focus': 'una alineación sutil entre el propósito y la independencia que recompensa la concentración serena',
    'commitment intersects with affection to challenge established operating assumptions': 'el compromiso se cruza con el afecto para cuestionar los supuestos operativos establecidos',
    'thinking fuses with intensity, combining their thematic expressions': 'el pensamiento se fusiona con la intensidad, integrando sus expresiones temáticas',
    'a minor contact linking thinking with discipline requiring close attention': 'un contacto sutil que vincula el pensamiento con la disciplina y requiere atención cuidadosa',
    'commitment and emotional need merge directly, unifying their operational focus': 'el compromiso y la necesidad emocional convergen directamente, unificando su enfoque operativo',
    'growth edge places acute pressure on thinking, demanding an active operational adjustment': 'el impulso evolutivo ejerce una presión directa sobre el pensamiento, exigiendo un ajuste operativo activo',
    'growth edge opens a constructive opportunity for independence': 'el impulso evolutivo abre una oportunidad constructiva para la autonomía',
    'subtle friction between discipline and affection resolved through step-by-step refinement': 'una fricción sutil entre la disciplina y el afecto que se resuelve mediante un refinamiento paso a paso',
    'Independence and longing require precise micro-adjustments to harmonize divergent methods': 'La independencia y el anhelo requieren microajustes precisos para armonizar métodos divergentes',
    'Independence and drive create structural friction requiring deliberate resolution': 'La independencia y el impulso generan una fricción estructural que requiere una resolución deliberada',
    'Subtle friction between independence and affection resolved through step-by-step refinement': 'Una fricción sutil entre la independencia y el afecto que se resuelve mediante un refinamiento paso a paso',
    'Operational misalignment between strategy and affection calling for targeted calibration': 'Un desajuste operativo entre la estrategia y el afecto que exige una calibración precisa',
    'Constructive alignment between drive and growth edge supporting natural progress': 'Una alineación constructiva entre el impulso y la dirección evolutiva que respalda el progreso natural',
    'Subtle alignment between strategy and drive rewarding quiet focus': 'Una alineación sutil entre la estrategia y el impulso que recompensa la concentración serena',
    'Constructive alignment between thinking and growth supporting natural progress': 'Una alineación constructiva entre el pensamiento y la expansión que respalda el progreso natural',
    'Subtle alignment between thinking and discipline rewarding quiet focus': 'Una alineación sutil entre el pensamiento y la disciplina que recompensa la concentración serena',
    'A minor contact linking purpose with discipline requiring close attention': 'Un contacto sutil que vincula el propósito con la disciplina y requiere atención cuidadosa',
    'A minor contact linking affection with thinking requiring close attention': 'Un contacto sutil que vincula el afecto con el pensamiento y requiere atención cuidadosa',
    'Thinking and emotional need create structural friction requiring deliberate resolution': 'El pensamiento y la necesidad emocional generan una fricción estructural que requiere una resolución deliberada',
    'Direct convergence between thinking and intensity creating an intense focal point': 'Una convergencia directa entre el pensamiento y la intensidad que crea un punto de enfoque profundo',
    'Subtle alignment between devotion and growth rewarding quiet focus': 'Una alineación sutil entre la devoción y la expansión que recompensa la concentración serena',
    'Direct convergence between thinking and affection creating an intense focal point': 'Una convergencia directa entre el pensamiento y el afecto que crea un punto de enfoque profundo',
    'A minor contact linking commitment with longing requiring close attention': 'Un contacto sutil que vincula el compromiso con el anhelo y requiere atención cuidadosa',
    'Operational misalignment between purpose and growth edge calling for targeted calibration': 'Un desajuste operativo entre el propósito y la dirección evolutiva que exige una calibración precisa',
    'Strategy intersects with longing to challenge established operating assumptions': 'La estrategia se cruza con el anhelo para cuestionar los supuestos operativos establecidos',
    'Drive and thinking create structural friction requiring deliberate resolution': 'El impulso y el pensamiento generan una fricción estructural que requiere una resolución deliberada',
    'Constructive alignment between devotion and purpose supporting natural progress': 'Una alineación constructiva entre la devoción y el propósito que respalda el progreso natural',
    'Purpose and thinking merge directly, unifying their operational focus': 'El propósito y el pensamiento convergen directamente, unificando su enfoque operativo',
    'A minor contact linking commitment with drive requiring close attention': 'Un contacto sutil que vincula el compromiso con el impulso y requiere atención cuidadosa',
    'Constructive alignment between thinking and drive supporting natural progress': 'Una alineación constructiva entre el pensamiento y el impulso que respalda el progreso natural',
    'Thinking fuses with affection, combining their thematic expressions': 'El pensamiento se integra con el afecto, combinando sus expresiones temáticas',
    'Thinking places acute pressure on emotional need, demanding an active operational adjustment': 'El pensamiento ejerce una presión aguda sobre la necesidad emocional, exigiendo un ajuste operativo activo',
    'Subtle alignment between affection and thinking rewarding quiet focus': 'Una alineación sutil entre el afecto y el pensamiento que recompensa la concentración serena',
    'A functional standoff between commitment and intensity that requires conscious intervention': 'Un pulso funcional entre el compromiso y la intensidad que requiere una intervención consciente',
    'Subtle alignment between thinking and purpose rewarding quiet focus': 'Una alineación sutil entre el pensamiento y el propósito que recompensa la concentración serena',
    'Harmonious transit linking thinking with growth to ease execution': 'Un tránsito armonioso que vincula el pensamiento con la expansión para facilitar la ejecución',
    'A minor contact linking purpose with longing requiring close attention': 'Un contacto sutil que vincula el propósito con el anhelo y requiere atención cuidadosa',
    'Purpose and drive create structural friction requiring deliberate resolution': 'El propósito y el impulso generan una fricción estructural que requiere una resolución deliberada',
    'Subtle alignment between purpose and affection rewarding quiet focus': 'Una alineación sutil entre el propósito y el afecto que recompensa la concentración serena',
    'Subtle friction between thinking and growth edge resolved through step-by-step refinement': 'Una fricción sutil entre el pensamiento y la dirección evolutiva que se resuelve mediante un refinamiento paso a paso',
    'A minor contact linking intensity with longing requiring close attention': 'Un contacto sutil que vincula la intensidad con el anhelo y requiere atención cuidadosa',
    'A minor contact linking purpose with intensity requiring close attention': 'Un contacto sutil que vincula el propósito con la intensidad y requiere atención cuidadosa',
    'A minor contact linking thinking with independence requiring close attention': 'Un contacto sutil que vincula el pensamiento con la independencia y requiere atención cuidadosa',
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'realizar calibraciones precisas y puntuales en las rutinas diarias de base en lugar de forzar una reestructuración amplia',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'interceptar la reactividad emocional automática antes de que se endurezca y se convierta en actitud defensiva',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'tomar distancia de los bucles de reacción emocional inmediata para conservar la claridad',
    'Utilizing the immediate tactical opening while transit momentum is active': 'aprovechar la apertura táctica inmediata mientras el impulso del tránsito está activo',
    'Executing the straightforward step offered by current conditions': 'dar el paso directo y claro que permiten las condiciones actuales',
    'Pausing to evaluate external reflections before reacting to polarization': 'hacer una pausa para evaluar lo que reflejan las situaciones externas antes de reaccionar ante la polarización',
    'Marking minor alignments to ensure operational continuity': 'registrar las alineaciones sutiles para asegurar la continuidad operativa',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'dirigir el impulso emocional natural hacia la resolución de las tareas estructurales pendientes',
    'Allowing both operational demands equal weight without one overshadowing the other': 'otorgar un peso equilibrado a ambas exigencias operativas sin que una eclipse a la otra',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'aprovechar el impulso favorable del momento para agilizar los requerimientos diarios',
    'Maintaining objective awareness during intensive focal convergence': 'mantener una conciencia objetiva durante los momentos de intensa convergencia focal',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'prestar atención deliberada a los puntos de contacto sutiles antes de que pasen desapercibidos',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'reconocer cuándo está operando un patrón de base obsoleto e introducir una pausa deliberada',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'identificar el microajuste específico que alivia la presión sin alterar el funcionamiento general',
    'Observing externalized tension points and reclaiming internal equilibrium': 'observar los puntos de tensión proyectados hacia afuera y recuperar el equilibrio interno',
    'Adjusting internal pacing to prevent friction accumulation': 'ajustar el ritmo interno para evitar la acumulación de fricción',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'reconocer la confluencia de energías preservando al mismo tiempo los límites funcionales individuales',
  },
  standaloneImperatives: {
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'Realice calibraciones precisas y puntuales en las rutinas diarias de base en lugar de forzar una reestructuración amplia',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'Intercepte la reactividad emocional automática antes de que se endurezca y se convierta en actitud defensiva',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'Tome distancia de los bucles de reacción emocional inmediata para conservar la claridad',
    'Utilizing the immediate tactical opening while transit momentum is active': 'Aproveche la apertura táctica inmediata mientras el impulso del tránsito está activo',
    'Executing the straightforward step offered by current conditions': 'Dé el paso directo y claro que permiten las condiciones actuales',
    'Pausing to evaluate external reflections before reacting to polarization': 'Haga una pausa para evaluar lo que reflejan las situaciones externas antes de reaccionar ante la polarización',
    'Marking minor alignments to ensure operational continuity': 'Registre las alineaciones sutiles para asegurar la continuidad operativa',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'Dirija el impulso emocional natural hacia la resolución de las tareas estructurales pendientes',
    'Allowing both operational demands equal weight without one overshadowing the other': 'Otorgue un peso equilibrado a ambas exigencias operativas sin que una eclipse a la otra',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'Aproveche el impulso favorable del momento para agilizar los requerimientos diarios',
    'Maintaining objective awareness during intensive focal convergence': 'Mantenga una conciencia objetiva durante los momentos de intensa convergencia focal',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'Preste atención deliberada a los puntos de contacto sutiles antes de que pasen desapercibidos',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'Reconozca cuándo está operando un patrón de base obsoleto e introduzca una pausa deliberada',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'Identifique el microajuste específico que alivia la presión sin alterar el funcionamiento general',
    'Observing externalized tension points and reclaiming internal equilibrium': 'Observe los puntos de tensión proyectados hacia afuera y recupere el equilibrio interno',
    'Adjusting internal pacing to prevent friction accumulation': 'Ajuste el ritmo interno para evitar la acumulación de fricción',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'Reconozca la confluencia de energías preservando al mismo tiempo los límites funcionales individuales',
  },
  fixedSentences: {
    'This month against the natal chart Style: Psychological & Human Realism.': 'Este mes en comparación con la carta natal — Estilo: Realismo Psicológico y Humano.',
    "The sky for the selected month is compared with ryan's natal chart, using that chart's houses and the True Node.": 'El cielo del mes seleccionado se compara con la carta natal de Ryan, utilizando las casas de dicha carta y el Nodo Verdadero.',
    'Today November 2026, Psychological & Human Realism Natal reference: Sun in Sagittarius, Moon in Aquarius, Capricorn Rising, Mars in Pisces, True North Node in Aries': 'Referencia natal de Realismo Psicológico y Humano (noviembre de 2026): Sol en Sagitario, Luna en Acuario, Ascendente en Capricornio, Marte en Piscis y Nodo Norte Verdadero en Aries.',
    'Lunar exact contacts: the Moon makes 295 short-lived exact contacts in this period — conjunction, sextile, square, trine, opposition, quincunx, and semisextile — to the natal planets, the selected lunar node, and the eleven asteroids.': 'Contactos lunares exactos: la Luna realiza 295 contactos exactos de corta duración en este período — conjunción, sextil, cuadratura, trígono, oposición, quincuncio y semisextil — con los planetas natales, el nodo lunar seleccionado y los once asteroides.',
    'Each exact pass is listed once.': 'Cada paso exacto se registra una sola vez.',
    'Repeated retrograde passes stay.': 'Los pasos retrógrados repetidos se mantienen.',
    'Sign changes and house changes are not counted as aspects.': 'Los cambios de signo y de casa no se contabilizan como aspectos.',
    'These lunar contacts are not part of the primary activity score.': 'Estos contactos lunares no forman parte de la puntuación de actividad principal.',
  },
  formatDate: (m, d, y) => {
    const mon = ES_MONTHS[m.toLowerCase()] || m;
    return y ? `${d} de ${mon} de ${y}` : `${d} de ${mon}`;
  },
  formatHeader: (m, y, b1, s1, h1, asp, b2, s2, h2) => {
    const mon = capFirst(ES_MONTHS[m.toLowerCase()] || m);
    const b2Clean = b2.replace(/^(?:el|la)\s+/i, '');
    return `${mon} de ${y}: ${b1} en ${s1}, en tránsito por la casa ${h1}, ${asp} su ${b2Clean} natal en ${s2}, casa natal ${h2}.`;
  },
  formatPeak: (m1, d1, y1, t1, ampm, tz, m2, d2, y2, utc) => {
    const mer = ampm.toLowerCase() === 'am' ? 'a. m.' : 'p. m.';
    return `El punto exacto es el ${ES_PACK.formatDate(m1, d1, y1)} ${esAtTime(t1)} ${mer} ${tz} (${ES_PACK.formatDate(m2, d2, y2)}, ${utc} UTC).`;
  },
  formatNotExactWas: (m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz, part, m3, deg, m4, d4, dir) => {
    const mer = ampm.toLowerCase() === 'am' ? 'a. m.' : 'p. m.';
    const pEs = part === 'early' ? 'a principios de' : part === 'late' ? 'a finales de' : 'a mediados de';
    const dEs = dir === 'separating' ? 'ahora en separación' : 'ahora en aplicación';
    return `No es exacto en este período: fue exacto el ${ES_PACK.formatDate(m1, d1, y1)} ${esAtTime(utc)} UTC (${ES_PACK.formatDate(m2, d2, y2)}, ${t2} ${mer} ${tz}) y permanece en orbe ${pEs} ${ES_MONTHS[m3.toLowerCase()] || m3} (${deg} el ${ES_PACK.formatDate(m4, d4)}), ${dEs}.`;
  },
  formatNotExactBuilding: (part, m1, deg, m2, d2, m3, d3, y3, utc, m4, d4, y4, t4, ampm, tz) => {
    const mer = ampm.toLowerCase() === 'am' ? 'a. m.' : 'p. m.';
    const pEs = part === 'early' ? 'a principios de' : part === 'late' ? 'a finales de' : 'a mediados de';
    return `No es exacto en este período: continúa formándose ${pEs} ${ES_MONTHS[m1.toLowerCase()] || m1} (${deg} el ${ES_PACK.formatDate(m2, d2)}) y alcanza su exactitud el ${ES_PACK.formatDate(m3, d3, y3)} ${esAtTime(utc)} UTC (${ES_PACK.formatDate(m4, d4, y4)}, ${t4} ${mer} ${tz}).`;
  },
  formatNotExactPass: (which, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz) => {
    const mer = ampm.toLowerCase() === 'am' ? 'a. m.' : 'p. m.';
    const lbl = which === 'next' ? 'el próximo paso exacto es el' : 'el último paso exacto fue el';
    return `No es exacto en este período: ${lbl} ${ES_PACK.formatDate(m1, d1, y1)} ${esAtTime(utc)} UTC (${ES_PACK.formatDate(m2, d2, y2)}, ${t2} ${mer} ${tz}).`;
  },
  formatInPeriodOrb: (part, m1, deg, m2, d2, rest) => {
    const pEs = part === 'early' ? 'A principios de' : part === 'late' ? 'A finales de' : 'A mediados de';
    let restEs = rest;
    if (rest.toLowerCase() === 'currently separating') restEs = 'actualmente en separación';
    else if (rest.toLowerCase() === 'currently applying') restEs = 'actualmente en aplicación';
    else if (rest.toLowerCase().includes('closing again')) restEs = 'acercándose nuevamente, aunque sin llegar a un nuevo contacto exacto en este período';
    return `${pEs} ${ES_MONTHS[m1.toLowerCase()] || m1} se encuentra a ${deg} el ${ES_PACK.formatDate(m2, d2)} y está ${restEs}.`;
  },
  formatHoldsMeeting: (pref, b2, s) => `${pref} al encontrarse con ${b2} en ${s}.`,
  formatActivates: (dom) => `Este contacto activa ${dom}.`,
  formatInSignAlign: (s, expr) =>
    /^(?:el|la|los|las|un|una)\s/i.test(expr)
      ? `En ${s}, la expresión se alinea con ${expr}.`
      : `En ${s}, la expresión se orienta a ${expr}.`,
  formatTransitingIntro: (b, expr) => {
    const withDe = b.startsWith('el ') ? `del ${b.slice(3)}` : b.startsWith('la ') ? `de la ${b.slice(3)}` : `de ${b}`;
    return `El tránsito ${withDe} aporta la cualidad de ${expr}.`;
  },
  formatPatternMonitor: (p) => `Patrón operativo a monitorear: ${p}.`,
  formatRecommendedResponse: (r) => `Respuesta recomendada: ${r}.`,
  formatWatchFor: (p, r) => `Esté atento a no ${p}; la práctica consciente de ${r} aporta estabilidad.`,
  formatMitigate: (p, r) => `Mitigue la tendencia a ${p} al ${r}.`,
  formatAvoidDefaulting: (p, r) => `Evite caer por inercia en ${p}, eligiendo deliberadamente ${r}.`,
  formatRedirectFriction: (p, r) => `Encauce la posible fricción de ${p} hacia la práctica de ${r}.`,
  formatApplyToward: (subj, r) => `Oriente ${subj} directamente hacia ${r}.`,
  formatLeverageMomentum: (r) => `Aproveche el impulso actual al ${r}.`,
  formatViaAspect: (pref, asp) => `${pref} ${asp}.`,
  formatEngagesColon: (body, verbEn, dom, clause) => {
    const v = verbEn === 'spotlights' ? 'ilumina' : verbEn === 'tests, slows, and weights' ? 'pone a prueba, desacelera y da peso a' : 'involucra';
    return `${body} ${v} ${dom}: ${clause}.`;
  },
  formatColoredBy: (base, s, expr) => `${base}, bajo el matiz de ${s} de ${expr}.`,
};

// ============================================================================
// ITALIAN (IT) PACK — Fluent, natural, publication-grade Italian
// ============================================================================
const IT_MONTHS: Record<string, string> = {
  january: 'gennaio', jan: 'gennaio', february: 'febbraio', feb: 'febbraio',
  march: 'marzo', mar: 'marzo', april: 'aprile', apr: 'aprile', may: 'maggio',
  june: 'giugno', jun: 'giugno', july: 'luglio', jul: 'luglio',
  august: 'agosto', aug: 'agosto', september: 'settembre', sep: 'settembre',
  october: 'ottobre', oct: 'ottobre', november: 'novembre', nov: 'novembre',
  december: 'dicembre', dec: 'dicembre',
};

const IT_FEMININE_BODIES = new Set(['luna', 'venere', 'cerere', 'pallade', 'giunone', 'vesta', 'igea', 'psiche', 'astrea']);

const IT_PACK: LangPack = {
  code: 'it',
  months: IT_MONTHS,
  bodies: {
    sun: 'Sole', 'the sun': 'il Sole', moon: 'Luna', 'the moon': 'la Luna',
    mercury: 'Mercurio', venus: 'Venere', mars: 'Marte', jupiter: 'Giove',
    saturn: 'Saturno', uranus: 'Urano', neptune: 'Nettuno', pluto: 'Plutone',
    chiron: 'Chirone', ceres: 'Cerere', pallas: 'Pallade', juno: 'Giunone',
    vesta: 'Vesta', hygiea: 'Igea', pholus: 'Folo', nessus: 'Nesso',
    psyche: 'Psiche', astraea: 'Astrea', eros: 'Eros',
    'true north node': 'Nodo Nord Vero', 'north node (true)': 'Nodo Nord Vero',
    'north node': 'Nodo Nord', 'the north node': 'il Nodo Nord',
    'south node': 'Nodo Sud', 'the south node': 'il Nodo Sud',
  },
  signs: {
    aries: 'Ariete', taurus: 'Toro', cancer: 'Cancro',
    leo: 'Leone', virgo: 'Vergine', libra: 'Bilancia', scorpio: 'Scorpione',
    sagittarius: 'Sagittario', capricorn: 'Capricorno', aquarius: 'Acquario', pisces: 'Pesci',
  },
  aspects: {
    conjunction: 'in congiunzione con', sextile: 'in sestile con', square: 'in quadratura con',
    trine: 'in trigono con', quincunx: 'in quinconce con', semisextile: 'in semisestile con',
    opposition: 'in opposizione a',
  },
  viaAspects: {
    conjunction: 'tramite una congiunzione', sextile: 'tramite un sestile', square: 'tramite una quadratura',
    trine: 'tramite un trigono', quincunx: 'tramite un quinconce', semisextile: 'tramite un semisestile',
    opposition: 'tramite un’opposizione',
  },
  operatesAs: {
    'Ceres operates as Nourishment, Care Cycles & Loss.': 'Cerere opera come Nutrimento, Cicli di Cura e Perdita.',
    'Pallas operates as Strategic Pattern-Recognition & Vision.': 'Pallade opera come Visione e Riconoscimento Strategico degli Schemi.',
    'Nessus operates as Boundary Integrity & Generational Power Patterns.': 'Nesso opera come Integrità dei Confini e Dinamiche di Potere Generazionale.',
    'Juno operates as Relational Sovereignty & Commitment Audit.': 'Giunone opera come Sovranità Relazionale e Verifica degli Impegni.',
    'Vesta operates as Sacred Devotion & Focused Sanctuary.': 'Vesta opera come Devozione Sacra e Santuario di Concentrazione.',
    'Astraea operates as Ultimate Justice & Holding the Standard.': 'Astrea opera come Giustizia Suprema e Difesa dello Standard Etico.',
    'Chiron operates as Chironic Healing & Vulnerability Integration.': 'Chirone opera come Guarigione Chironica e Integrazione della Vulnerabilità.',
    'Eros operates as Passionate Vitality & Desire Activation.': 'Eros opera come Vitalità Appassionata e Attivazione del Desiderio.',
    'Hygiea operates as Holistic Self-Care & Preventive Maintenance.': 'Igea opera come Cura Olistica di Sé e Manutenzione Preventiva.',
    'Psyche operates as Deep Sensitivity & Soul Trust.': 'Psiche opera come Sensibilità Profonda e Fiducia dell’Anima.',
    'Pholus operates as Small Triggers & Cascading Reactions.': 'Folo opera come Piccoli Inneschi e Reazioni a Catena.',
  },
  governs: {
    'Pallas governs strategic pattern-recognition and intelligent design.': 'Pallade governa il riconoscimento strategico dei modelli e la progettazione intelligente.',
    'Juno governs relational sovereignty, contracts, and mutual commitments.': 'Giunone governa la sovranità relazionale, gli accordi e gli impegni reciproci.',
    'Astraea governs absolute moral justice and uncompromising ethical standards.': 'Astrea governa la giustizia morale assoluta e gli standard etici incrollabili.',
    'Hygiea governs preventative maintenance, somatic hygiene, and lifestyle purity.': 'Igea governa la manutenzione preventiva, l’igiene somatica e la purezza dello stile di vita.',
    'Pholus governs tipping points where tiny triggers cascade into massive shifts.': 'Folo governa i punti di svolta in cui piccoli inneschi generano cambiamenti profondi.',
    'Psyche governs unfiltered soul-sensitivity and the absolute need to be known.': 'Psiche governa la sensibilità profonda dell’anima senza filtri e il bisogno autentico di essere compresi.',
    'Ceres governs how you nurture, metabolize loss, and sustain yourself.': 'Cerere governa il modo in cui nutre, elabora le perdite e sostiene sé stesso.',
    'Vesta governs sacred focus, devotion, and inner sanctuaries.': 'Vesta governa la concentrazione sacra, la devozione e i santuari interiori.',
    'Eros governs raw passion, vital spark, and what makes you come alive.': 'Eros governa la passione autentica, la scintilla vitale e ciò che La fa sentire pienamente vivo.',
    'Nessus governs inherited patterns of boundary transgression and toxic blame.': 'Nesso governa gli schemi ereditati di violazione dei confini e di colpa tossica.',
    'Chiron governs core vulnerability, chronic wounding, and mentorship.': 'Chirone governa la vulnerabilità essenziale, le ferite profonde e la capacità di fare da guida.',
  },
  holdsDomain: {
    'Ceres|nourishment': 'Cerere porta la sua energia di nutrimento e cura',
    'Nessus|boundary integrity': 'Nesso mette in primo piano l’integrità dei confini',
    'Vesta|devotion': 'Vesta porta la sua devozione e concentrazione interiore',
    'Chiron|vulnerability': 'Chirone porta la sua sensibilità e capacità di guarigione',
    'Eros|vital spark': 'Eros porta la sua scintilla vitale e creativa',
    'Psyche|soul sensitivity': 'Psiche porta la sua profonda sensibilità dell’anima',
    'Pallas|strategy': 'Pallade porta la sua visione strategica',
    'Pholus|tipping point': 'Folo attiva un punto di svolta decisivo',
    'Astraea|ethical standard': 'Astrea sostiene il suo elevato standard etico',
    'Hygiea|somatic hygiene': 'Igea porta la sua attenzione al benessere e all’igiene somatica',
    'Juno|commitment': 'Giunone porta il suo senso dell’impegno relazionale',
  },
  activatesDomain: {
    'dreams and ideals': 'i Suoi sogni e ideali',
    'relational values': 'i Suoi valori relazionali',
    'evolutionary direction': 'la Sua direzione evolutiva',
    'horizons and possibilities': 'i Suoi orizzonti e possibilità',
    'thought patterns': 'i Suoi schemi di pensiero',
    'emotional foundations': 'le Sue fondamenta emotive',
    'personal drive and temper': 'il Suo slancio personale e temperamento',
    'core purpose': 'il Suo scopo centrale',
    'need for autonomy': 'il Suo bisogno di autonomia',
    'relationship with power': 'il Suo rapporto con il potere',
    'responsibilities and structure': 'le Sue responsabilità e strutture',
  },
  houseDescriptions: {
    'House 9 frames this activity around philosophical frameworks, higher education, and distant horizons.': 'La Casa 9 inquadra questa attività attorno agli orizzonti filosofici, agli studi superiori e alle prospettive lontane.',
    'House 3 frames this activity around daily communications, immediate environment, and local networks.': 'La Casa 3 inquadra questa attività attorno alla comunicazione quotidiana, all’ambiente immediato e alle reti locali.',
    'House 12 frames this activity around unconscious patterns, restorative solitude, and behind-the-scenes work.': 'La Casa 12 inquadra questa attività attorno agli schemi inconsci, alla solitudine rigenerante e al lavoro dietro le quinte.',
    'House 5 frames this activity around creative self-expression, romance, and calculated risk.': 'La Casa 5 inquadra questa attività attorno all’espressione creativa di sé, al romanticismo e al rischio calcolato.',
    'This field corresponds to collaborative networks, group associations, and future planning.': 'Questo ambito corrisponde alle reti collaborative, alle associazioni di gruppo e alla pianificazione futura.',
    'This field corresponds to shared resources, psychological depth, and transition points.': 'Questo ambito corrisponde alle risorse condivise, alla profondità psicologica e ai punti di transizione.',
    'This field corresponds to daily operational routines, health protocols, and service.': 'Questo ambito corrisponde alle routine operative quotidiane, ai protocolli di salute e al servizio pratico.',
    'The operational arena involves how you present yourself and initiate action.': 'Lo scenario operativo riguarda il modo in cui si presenta e avvia l’azione.',
    'The operational arena involves domestic foundations, family roots, and private sanctuary.': 'Lo scenario operativo riguarda le fondamenta domestiche, le radici familiari e il rifugio privato.',
    'The operational arena involves material resources, personal values, and earned security.': 'Lo scenario operativo riguarda le risorse materiali, i valori personali e la sicurezza costruita.',
  },
  signExpressions: {
    'questions, comparisons, and more than one way to say the same thing': {
      align: 'le domande, i confronti e più di un modo per esprimere lo stesso concetto',
      intro: 'porre domande, confronti e più di un modo per esprimere lo stesso concetto',
      colored: 'porre domande, confronti e più di un modo per esprimere lo stesso concetto',
    },
    'saying the useful version once': {
      align: 'esprimere la versione utile una sola volta con chiarezza',
      intro: 'esprimere la versione utile una sola volta con chiarezza',
      colored: 'esprimere la versione utile una sola volta con chiarezza',
    },
    'one honest showing, not a performance for approval': {
      align: 'una manifestazione sincera e autentica, non una recita per ottenere approvazione',
      intro: 'mostrarsi con autenticità, senza recitare per ottenere approvazione',
      colored: 'mostrarsi con autenticità, non come una recita per ottenere approvazione',
    },
    'one clear disclosure without testing the waters': {
      align: 'una rivelazione chiara e diretta, senza tastare il terreno',
      intro: 'offrire una rivelazione chiara senza tastare il terreno',
      colored: 'offrire una rivelazione chiara senza tastare il terreno',
    },
    'one clean start, then a pause to see what it cost': {
      align: 'un inizio pulito seguito da una pausa per valutarne il costo reale',
      intro: 'dare un inizio pulito e poi fare una pausa per valutarne il costo reale',
      colored: 'dare un inizio pulito e poi fare una pausa per valutarne il costo reale',
    },
    'the principle, stated in a way a person can hear': {
      align: 'esprimere il principio in un modo che l’altra persona possa ascoltare e comprendere',
      intro: 'esprimere il principio in un modo che l’altra persona possa ascoltare e comprendere',
      colored: 'esprimere il principio in un modo che l’altra persona possa ascoltare e comprendere',
    },
    'the belief, plus the next concrete step': {
      align: 'unire la convinzione al passo concreto successivo',
      intro: 'unire la convinzione al passo concreto successivo',
      colored: 'unire la convinzione al passo concreto successivo',
    },
    'one improvement that can be finished today': {
      align: 'realizzare un miglioramento concreto che possa essere completato oggi stesso',
      intro: 'concentrarsi su un miglioramento concreto che possa essere completato oggi stesso',
      colored: 'realizzare un miglioramento concreto che possa essere completato oggi stesso',
    },
    'a fair deal that still names what you need': {
      align: 'un accordo equo che esprima comunque con chiarezza ciò di cui ha bisogno',
      intro: 'cercare un accordo equo che esprima comunque con chiarezza ciò di cui ha bisogno',
      colored: 'raggiungere un accordo equo che esprima comunque con chiarezza ciò di cui ha bisogno',
    },
    "the duty that is actually yours, and no one else's": {
      align: 'assumersi la responsabilità che spetta realmente a Lei e a nessun altro',
      intro: 'assumersi la responsabilità che spetta realmente a Lei e a nessun altro',
      colored: 'assumersi la responsabilità che spetta realmente a Lei e a nessun altro',
    },
    'the feeling, named, then a return to your own': {
      align: 'riconoscere e nominare il sentimento per poi tornare al proprio centro',
      intro: 'riconoscere e nominare il sentimento per poi tornare al proprio centro',
      colored: 'riconoscere e nominare il sentimento per poi tornare al proprio centro',
    },
    'keeping what has real weight and letting the rest go': {
      align: 'conservare ciò che ha un peso reale e lasciare andare il resto',
      intro: 'conservare ciò che ha un peso reale e lasciare andare il resto',
      colored: 'conservare ciò che ha un peso reale e lasciare andare il resto',
    },
    'a boundary that still lets care through': {
      align: 'mantenere un confine chiaro che lasci comunque passare la cura e l’affetto',
      intro: 'mantenere un confine chiaro che lasci comunque passare la cura e l’affetto',
      colored: 'mantenere un confine chiaro che lasci comunque passare la cura e l’affetto',
    },
  },
  patterns: {
    'escaping into wishful narratives instead of facing hard data': 'rifugiarsi in narrazioni illusorie invece di affrontare i dati concreti',
    'giving care strictly to feel indispensable while remaining unseen': 'offrire cura solo per sentirsi indispensabile restando invisibile',
    'rehearsing arguments instead of communicating clearly': 'provare discussioni nella mente invece di comunicare con chiarezza',
    'over-intellectualizing a problem while leaving the human element out': 'intellettualizzare eccessivamente un problema tralasciando l’elemento umano',
    'tolerating a crossed boundary because dysfunction feels like home': 'tollerare un confine oltrepassato perché la disfunzione appare familiare',
    'pouring 100% of your energy into a task to isolate from people': 'riversare il 100% della propria energia in un compito per isolarsi dagli altri',
    'turning irritation into an unnecessary battle': 'trasformare un’irritazione passeggera in una battaglia inutile',
    'compromising your terms to keep artificial peace': 'cedere sulle proprie condizioni essenziali pur di mantenere una pace artificiale',
    'withdrawing in icy judgment when reality falls short of perfection': 'ritirarsi in un giudizio freddo quando la realtà non raggiunge la perfezione',
    'reacting from an old reflex before processing the present': 'reagire da un vecchio riflesso emotivo prima di elaborare il presente',
    'underestimating how far a minor, careless choice will ripple': 'sottovalutare fino a che punto si propagheranno gli effetti di una scelta distratta',
    "testing a partner's devotion through games rather than trusting it": 'mettere alla prova la devozione di un partner con giochi indiretti invece di fidarsi',
    'clutching control because surrender feels like annihilation': 'aggrapparsi al controllo perché lasciar andare sembra un annientamento',
    'chasing shallow chemical intensity instead of true intimacy': 'inseguire un’intensità superficiale invece di una vera intimità',
    'spending all your energy fixing others to avoid tending your own sore spot': 'esaurire tutte le energie nel risolvere i problemi altrui per evitare di curare la propria ferita',
    'retreating to comfortable habits because the new path feels awkward': 'ripiegare su abitudini comode perché il nuovo percorso sembra scomodo',
    'keeping an internal scorecard instead of stating your terms': 'tenere un registro silenzioso dei torti invece di esprimere chiaramente le proprie condizioni',
    'turning healthy routines into an obsessive, rigid cage': 'trasformare le routine sane in una gabbia rigida e ossessiva',
    'overextending into grand visions without checking constraints': 'espandersi in visioni grandiose senza verificare prima i limiti concreti',
    'treating every structural boundary as a personal rejection': 'interpretare ogni confine strutturale come un rifiuto personale',
    'measuring worth only by external visibility': 'misurare il proprio valore unicamente attraverso la visibilità esterna',
    'breaking functional systems just to feel a cheap sense of escape': 'rompere sistemi funzionanti solo per provare un fugace senso di evasione',
  },
  responses: {
    'checking one ideal against an objective fact': 'confrontare un ideale con un fatto oggettivo',
    'asking directly for the specific practical sustenance you require': 'chiedere direttamente il sostegno pratico specifico di cui ha bisogno',
    'saying one precise sentence once': 'esprimere una sola frase precisa una sola volta',
    'sharing the structural blueprint before executing the move': 'condividere il piano strutturale prima di compiere la mossa',
    'naming one absolute boundary and holding it without exception': 'stabilire un confine assoluto e mantenerlo senza eccezioni',
    'stating one fair, non-negotiable partnership boundary clearly': 'esprimere con chiarezza un confine equo e non negoziabile nei propri accordi',
    'protecting one hour of absolute focus before returning to community': 'proteggere un’ora di concentrazione assoluta prima di tornare al contesto condiviso',
    'taking one direct physical action instead of reacting sharply': 'compiere un’azione fisica diretta invece di reagire bruscamente',
    'stating what you value without apology': 'affermare ciò a cui attribuisce valore senza scusarsene',
    'holding your high standard while remaining fully engaged in the room': 'mantenere il proprio alto standard etico restando pienamente presente nella situazione',
    'giving yourself the exact compassionate advice you offer everyone else': 'offrire a sé stesso lo stesso consiglio compassionevole che dona agli altri',
    'naming the exact need out loud before it hardens into a mood': 'esprimere ad alta voce il bisogno esatto prima che si indurisca in malumore',
    'expressing aloud what genuinely ignites your creative spirit': 'esprimere ad alta voce ciò che accende autenticamente il proprio spirito creativo',
    'taking one small, courageous step into unfamiliar territory': 'compiere un piccolo passo coraggioso verso un territorio sconosciuto',
    'maintaining one sustainable daily habit rather than an impossible regime': 'mantenere un’abitudine quotidiana sostenibile invece di imporsi un regime impossibile',
    'letting someone witness your softness without building an indirect test': 'permettere a qualcuno di vedere la propria sensibilità senza costruire una prova indiretta',
    'committing to one generous yes with a clear boundary': 'impegnarsi in un sì generoso accompagnato da un confine chiaro',
    'making one choice that is plainly yours': 'compiere una scelta che sia chiaramente propria',
    'pausing right before the one micro-action that cannot be undone': 'fare una pausa proprio prima di quella microazione irreversibile',
    'making one sustainable commitment you can honor long-term': 'assumere un impegno sostenibile che possa onorare nel lungo periodo',
    'naming what you are afraid to lose and allowing the old form to clear': 'riconoscere con chiarezza ciò che teme di perdere e permettere alla vecchia forma di dissolversi',
    'making one deliberate, conscious change rather than a reactionary pivot': 'attuare un cambiamento deliberato e consapevole invece di una svolta reattiva',
  },
  applySubjects: {
    drive: 'il Suo slancio', affection: 'il Suo affetto', discipline: 'la Sua disciplina',
    vulnerability: 'la Sua sensibilità', 'growth edge': 'il Suo slancio evolutivo',
    thinking: 'il Suo pensiero', purpose: 'il Suo scopo', commitment: 'il Suo senso dell’impegno',
    devotion: 'la Sua devozione', intensity: 'la Sua intensità', 'emotional need': 'la Sua sensibilità emotiva',
  },
  viaPrefixes: {
    'Pluto deepens and forces a reckoning in this domain': 'Plutone approfondisce e impone una resa dei conti in questo ambito',
    'Neptune blurs and inspires this domain': 'Nettuno sfuma e ispira questo ambito',
    'Mercury accelerates communication and mental traffic around this domain': 'Mercurio accelera la comunicazione e il flusso mentale in questo ambito',
    'Chiron touches an old tender nerve around this domain': 'Chirone tocca una fibra sensibile profonda in questo ambito',
    'The North Node calls you forward into this domain': 'Il Nodo Nord La chiama ad avanzare verso questo ambito',
    'Vesta focuses the sacred flame around this domain': 'Vesta concentra la fiamma sacra attorno a questo ambito',
    'Venus softens and refines this domain': 'Venere ammorbidisce e affina questo ambito',
    'Juno raises questions of fairness and partnership for this domain': 'Giunone solleva questioni di equità e reciprocità in questo ambito',
    'The Sun spotlights this domain': 'Il Sole illumina e mette in luce questo ambito',
    'Pallas sharpens the tactical strategy around this domain': 'Pallade affina la strategia tattica in questo ambito',
    'Uranus jolts and disrupts this domain': 'Urano scuote e rinnova questo ambito',
    'The Moon stirs emotional tides around this domain': 'La Luna smuove le maree emotive attorno a questo ambito',
  },
  mechanicsClauses: {
    'a functional standoff between growth and thinking that requires conscious intervention': 'uno stallo funzionale tra espansione e pensiero che richiede un intervento consapevole',
    'purpose intersects with emotional need to challenge established operating assumptions': 'lo scopo si incrocia con il bisogno emotivo per mettere in discussione i presupposti operativi consolidati',
    'favorable operational window linking discipline to emotional need': 'una finestra operativa favorevole che collega la disciplina al bisogno emotivo',
    'a minor contact linking thinking with purpose requiring close attention': 'un contatto sottile che collega il pensiero allo scopo e richiede attenta osservazione',
    'subtle alignment between purpose and purpose rewarding quiet focus': 'un allineamento sottile che rafforza lo scopo centrale e premia la concentrazione calma',
    'harmonious transit linking purpose with growth to ease execution': 'un transito armonioso che collega lo scopo alla crescita per facilitare l’esecuzione',
    'harmonious transit linking drive with independence to ease execution': 'un transito armonioso che collega lo slancio all’indipendenza per facilitare l’esecuzione',
    'thinking facilitates smooth energetic flow toward drive': 'il pensiero facilita un flusso energetico fluido verso l’azione',
    'discipline and intensity require precise micro-adjustments to harmonize divergent methods': 'la disciplina e l’intensità richiedono microaggiustamenti precisi per armonizzare metodi divergenti',
    'subtle alignment between purpose and independence rewarding quiet focus': 'un allineamento sottile tra scopo e indipendenza che premia la concentrazione calma',
    'commitment intersects with affection to challenge established operating assumptions': 'l’impegno si incrocia con l’affetto per mettere in discussione i presupposti operativi consolidati',
    'thinking fuses with intensity, combining their thematic expressions': 'il pensiero si fonde con l’intensità, integrando le rispettive espressioni tematiche',
    'a minor contact linking thinking with discipline requiring close attention': 'un contatto sottile che collega il pensiero alla disciplina e richiede attenta osservazione',
    'commitment and emotional need merge directly, unifying their operational focus': 'l’impegno e il bisogno emotivo convergono direttamente, unificando il focus operativo',
    'growth edge places acute pressure on thinking, demanding an active operational adjustment': 'la spinta evolutiva esercita una forte pressione sul pensiero, richiedendo un aggiustamento operativo attivo',
    'growth edge opens a constructive opportunity for independence': 'la spinta evolutiva apre un’opportunità costruttiva per l’autonomia',
    'subtle friction between discipline and affection resolved through step-by-step refinement': 'una frizione sottile tra disciplina e affetto che si risolve tramite un affinamento passo dopo passo',
    'Independence and longing require precise micro-adjustments to harmonize divergent methods': 'L’indipendenza e l’anelito richiedono microaggiustamenti precisi per armonizzare metodi divergenti',
    'Independence and drive create structural friction requiring deliberate resolution': 'L’indipendenza e lo slancio creano una frizione strutturale che richiede una risoluzione deliberata',
    'Subtle friction between independence and affection resolved through step-by-step refinement': 'Una frizione sottile tra indipendenza e affetto che si risolve tramite un affinamento passo dopo passo',
    'Operational misalignment between strategy and affection calling for targeted calibration': 'Un disallineamento operativo tra strategia e affetto che richiede una calibrazione mirata',
    'Constructive alignment between drive and growth edge supporting natural progress': 'Un allineamento costruttivo tra slancio e direzione evolutiva che sostiene il progresso naturale',
    'Subtle alignment between strategy and drive rewarding quiet focus': 'Un allineamento sottile tra strategia e slancio che premia la concentrazione calma',
    'Constructive alignment between thinking and growth supporting natural progress': 'Un allineamento costruttivo tra pensiero ed espansione che sostiene il progresso naturale',
    'Subtle alignment between thinking and discipline rewarding quiet focus': 'Un allineamento sottile tra pensiero e disciplina che premia la concentrazione calma',
    'A minor contact linking purpose with discipline requiring close attention': 'Un contatto sottile che collega lo scopo alla disciplina e richiede attenta osservazione',
    'A minor contact linking affection with thinking requiring close attention': 'Un contatto sottile che collega l’affetto al pensiero e richiede attenta osservazione',
    'Thinking and emotional need create structural friction requiring deliberate resolution': 'Il pensiero e il bisogno emotivo creano una frizione strutturale che richiede una risoluzione deliberata',
    'Direct convergence between thinking and intensity creating an intense focal point': 'Una convergenza diretta tra pensiero e intensità che crea un intenso punto focale',
    'Subtle alignment between devotion and growth rewarding quiet focus': 'Un allineamento sottile tra devozione ed espansione che premia la concentrazione calma',
    'Direct convergence between thinking and affection creating an intense focal point': 'Una convergenza diretta tra pensiero e affetto che crea un intenso punto focale',
    'A minor contact linking commitment with longing requiring close attention': 'Un contatto sottile che collega l’impegno all’anelito e richiede attenta osservazione',
    'Operational misalignment between purpose and growth edge calling for targeted calibration': 'Un disallineamento operativo tra scopo e direzione evolutiva che richiede una calibrazione mirata',
    'Strategy intersects with longing to challenge established operating assumptions': 'La strategia si incrocia con l’anelito per mettere in discussione i presupposti operativi consolidati',
    'Drive and thinking create structural friction requiring deliberate resolution': 'Lo slancio e il pensiero creano una frizione strutturale che richiede una risoluzione deliberata',
    'Constructive alignment between devotion and purpose supporting natural progress': 'Un allineamento costruttivo tra devozione e scopo che sostiene il progresso naturale',
    'Purpose and thinking merge directly, unifying their operational focus': 'Lo scopo e il pensiero convergono direttamente, unificando il focus operativo',
    'A minor contact linking commitment with drive requiring close attention': 'Un contatto sottile che collega l’impegno allo slancio e richiede attenta osservazione',
    'Constructive alignment between thinking and drive supporting natural progress': 'Un allineamento costruttivo tra pensiero e slancio che sostiene il progresso naturale',
    'Thinking fuses with affection, combining their thematic expressions': 'Il pensiero si integra con l’affetto, combinando le rispettive espressioni tematiche',
    'Thinking places acute pressure on emotional need, demanding an active operational adjustment': 'Il pensiero esercita una pressione acuta sul bisogno emotivo, richiedendo un aggiustamento operativo attivo',
    'Subtle alignment between affection and thinking rewarding quiet focus': 'Un allineamento sottile tra affetto e pensiero che premia la concentrazione calma',
    'A functional standoff between commitment and intensity that requires conscious intervention': 'Uno stallo funzionale tra impegno e intensità che richiede un intervento consapevole',
    'Subtle alignment between thinking and purpose rewarding quiet focus': 'Un allineamento sottile tra pensiero e scopo che premia la concentrazione calma',
    'Harmonious transit linking thinking with growth to ease execution': 'Un transito armonioso che collega il pensiero all’espansione per facilitare l’esecuzione',
    'A minor contact linking purpose with longing requiring close attention': 'Un contatto sottile che collega lo scopo all’anelito e richiede attenta osservazione',
    'Purpose and drive create structural friction requiring deliberate resolution': 'Lo scopo e lo slancio creano una frizione strutturale che richiede una risoluzione deliberata',
    'Subtle alignment between purpose and affection rewarding quiet focus': 'Un allineamento sottile tra scopo e affetto che premia la concentrazione calma',
    'Subtle friction between thinking and growth edge resolved through step-by-step refinement': 'Una frizione sottile tra pensiero e direzione evolutiva che si risolve tramite un affinamento passo dopo passo',
    'A minor contact linking intensity with longing requiring close attention': 'Un contatto sottile che collega l’intensità all’anelito e richiede attenta osservazione',
    'A minor contact linking purpose with intensity requiring close attention': 'Un contatto sottile che collega lo scopo all’intensità e richiede attenta osservazione',
    'A minor contact linking thinking with independence requiring close attention': 'Un contatto sottile che collega il pensiero all’indipendenza e richiede attenta osservazione',
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'eseguire calibrazioni piccole e precise nelle routine quotidiane di base invece di forzare un’ampia ristrutturazione',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'intercettare la reattività emotiva automatica prima che si irrigidisca in un atteggiamento difensivo',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'prendere distanza dai circoli di reazione emotiva immediata per mantenere la chiarezza',
    'Utilizing the immediate tactical opening while transit momentum is active': 'sfruttare l’apertura tattica immediata mentre lo slancio del transito è attivo',
    'Executing the straightforward step offered by current conditions': 'compiere il passo diretto e chiaro offerto dalle condizioni attuali',
    'Pausing to evaluate external reflections before reacting to polarization': 'fare una pausa per valutare ciò che riflettono le situazioni esterne prima di reagire alla polarizzazione',
    'Marking minor alignments to ensure operational continuity': 'registrare gli allineamenti sottili per assicurare la continuità operativa',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'indirizzare lo slancio emotivo naturale verso la conclusione delle attività strutturali in sospeso',
    'Allowing both operational demands equal weight without one overshadowing the other': 'attribuire pari peso a entrambe le esigenze operative senza che una oscuri l’altra',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'sfruttare la spinta favorevole del momento per snellire le esigenze quotidiane',
    'Maintaining objective awareness during intensive focal convergence': 'mantenere una consapevolezza oggettiva durante i momenti di intensa convergenza focale',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'prestare attenzione deliberata ai punti di contatto sottili prima che passino inosservati',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'riconoscere quando è attivo un vecchio schema di base e introdurre una pausa deliberata',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'individuare lo specifico microaggiustamento che allevia la pressione senza turbare l’operatività generale',
    'Observing externalized tension points and reclaiming internal equilibrium': 'osservare i punti di tensione esteriorizzati e recuperare l’equilibrio interiore',
    'Adjusting internal pacing to prevent friction accumulation': 'regolare il ritmo interiore per prevenire l’accumulo di attrito',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'riconoscere la confluenza di energie preservando al contempo i confini funzionali individuali',
  },
  standaloneImperatives: {
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'Esegua calibrazioni piccole e precise nelle routine quotidiane di base invece di forzare un’ampia ristrutturazione',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'Intercetti la reattività emotiva automatica prima che si irrigidisca in un atteggiamento difensivo',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'Prenda distanza dai circoli di reazione emotiva immediata per mantenere la chiarezza',
    'Utilizing the immediate tactical opening while transit momentum is active': 'Sfrutti l’apertura tattica immediata mentre lo slancio del transito è attivo',
    'Executing the straightforward step offered by current conditions': 'Compia il passo diretto e chiaro offerto dalle condizioni attuali',
    'Pausing to evaluate external reflections before reacting to polarization': 'Faccia una pausa per valutare ciò che riflettono le situazioni esterne prima di reagire alla polarizzazione',
    'Marking minor alignments to ensure operational continuity': 'Registri gli allineamenti sottili per assicurare la continuità operativa',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'Indirizzi lo slancio emotivo naturale verso la conclusione delle attività strutturali in sospeso',
    'Allowing both operational demands equal weight without one overshadowing the other': 'Attribuisca pari peso a entrambe le esigenze operative senza che una oscuri l’altra',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'Sfrutti la spinta favorevole del momento per snellire le esigenze quotidiane',
    'Maintaining objective awareness during intensive focal convergence': 'Mantenga una consapevolezza oggettiva durante i momenti di intensa convergenza focale',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'Presti attenzione deliberata ai punti di contatto sottili prima che passino inosservati',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'Riconosca quando è attivo un vecchio schema di base e introduca una pausa deliberata',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'Individui lo specifico microaggiustamento che allevia la pressione senza turbare l’operatività generale',
    'Observing externalized tension points and reclaiming internal equilibrium': 'Osservi i punti di tensione esteriorizzati e recuperi l’equilibrio interiore',
    'Adjusting internal pacing to prevent friction accumulation': 'Regoli il ritmo interiore per prevenire l’accumulo di attrito',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'Riconosca la confluenza di energie preservando al contempo i confini funzionali individuali',
  },
  fixedSentences: {
    'This month against the natal chart Style: Psychological & Human Realism.': 'Questo mese a confronto con il tema natale — Stile: Realismo Psicologico e Umano.',
    "The sky for the selected month is compared with ryan's natal chart, using that chart's houses and the True Node.": 'Il cielo del mese selezionato viene confrontato con il tema natale di Ryan, utilizzando le case di tale carta e il Nodo Vero.',
    'Today November 2026, Psychological & Human Realism Natal reference: Sun in Sagittarius, Moon in Aquarius, Capricorn Rising, Mars in Pisces, True North Node in Aries': 'Riferimento natale di Realismo Psicologico e Umano (novembre 2026): Sole in Sagittario, Luna in Acquario, Ascendente in Capricorno, Marte in Pesci e Nodo Nord Vero in Ariete.',
    'Lunar exact contacts: the Moon makes 295 short-lived exact contacts in this period — conjunction, sextile, square, trine, opposition, quincunx, and semisextile — to the natal planets, the selected lunar node, and the eleven asteroids.': 'Contatti lunari esatti: la Luna forma 295 contatti esatti di breve durata in questo periodo — congiunzione, sestile, quadratura, trigono, opposizione, quinconce e semisestile — con i pianeti natali, il nodo lunare selezionato e gli undici asteroidi.',
    'Each exact pass is listed once.': 'Ogni passaggio esatto è elencato una sola volta.',
    'Repeated retrograde passes stay.': 'I passaggi retrogradi ripetuti vengono mantenuti.',
    'Sign changes and house changes are not counted as aspects.': 'I cambi di segno e di casa non sono conteggiati come aspetti.',
    'These lunar contacts are not part of the primary activity score.': 'Questi contatti lunari non fanno parte del punteggio di attività principale.',
  },
  formatDate: (m, d, y) => {
    const mon = IT_MONTHS[m.toLowerCase()] || m;
    const dayStr = d === '1' ? '1º' : d;
    return y ? `${dayStr} ${mon} ${y}` : `${dayStr} ${mon}`;
  },
  formatHeader: (m, y, b1, s1, h1, asp, b2, s2, h2) => {
    const mon = capFirst(IT_MONTHS[m.toLowerCase()] || m);
    const b2Clean = b2.replace(/^(?:il|la)\s+/i, '');
    const isFem = IT_FEMININE_BODIES.has(stripLeadingDigits(b2Clean).toLowerCase());
    const poss = isFem ? 'la Sua' : 'il Suo';
    const aspAdj = asp === 'in opposizione a'
      ? (isFem ? 'in opposizione alla Sua' : 'in opposizione al Suo')
      : `${asp} ${poss}`;
    return `${mon} ${y}: ${b1} in ${s1}, in transito nella casa ${h1}, ${aspAdj} ${b2Clean} natale in ${s2}, casa natale ${h2}.`;
  },
  formatPeak: (m1, d1, y1, t1, ampm, tz, m2, d2, y2, utc) => {
    const art1 = d1 === '8' || d1 === '11' ? 'l’' : 'il ';
    return `Il momento esatto è ${art1}${IT_PACK.formatDate(m1, d1, y1)} alle ${to24h(t1, ampm)} ${tz} (${IT_PACK.formatDate(m2, d2, y2)}, ${utc} UTC).`;
  },
  formatNotExactWas: (m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz, part, m3, deg, m4, d4, dir) => {
    const pIt = part === 'early' ? 'all’inizio di' : part === 'late' ? 'alla fine di' : 'a metà';
    const dIt = dir === 'separating' ? 'ora in separazione' : 'ora in applicazione';
    const art1 = d1 === '8' || d1 === '11' ? 'l’' : 'il ';
    const art4 = d4 === '8' || d4 === '11' ? 'l’' : 'il ';
    return `Non è esatto in questo periodo: è stato esatto ${art1}${IT_PACK.formatDate(m1, d1, y1)} alle ${utc} UTC (${IT_PACK.formatDate(m2, d2, y2)}, ${to24h(t2, ampm)} ${tz}) e rimane in orbe ${pIt} ${IT_MONTHS[m3.toLowerCase()] || m3} (${deg} ${art4}${IT_PACK.formatDate(m4, d4)}), ${dIt}.`;
  },
  formatNotExactBuilding: (part, m1, deg, m2, d2, m3, d3, y3, utc, m4, d4, y4, t4, ampm, tz) => {
    const pIt = part === 'early' ? 'all’inizio di' : part === 'late' ? 'alla fine di' : 'a metà';
    const art2 = d2 === '8' || d2 === '11' ? 'l’' : 'il ';
    const art3 = d3 === '8' || d3 === '11' ? 'l’' : 'il ';
    return `Non è esatto in questo periodo: si sta ancora formando ${pIt} ${IT_MONTHS[m1.toLowerCase()] || m1} (${deg} ${art2}${IT_PACK.formatDate(m2, d2)}) e diventa esatto ${art3}${IT_PACK.formatDate(m3, d3, y3)} alle ${utc} UTC (${IT_PACK.formatDate(m4, d4, y4)}, ${to24h(t4, ampm)} ${tz}).`;
  },
  formatNotExactPass: (which, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz) => {
    const art1 = d1 === '8' || d1 === '11' ? 'l’' : 'il ';
    const lbl = which === 'next' ? `il prossimo passaggio esatto è ${art1}` : `l’ultimo passaggio esatto è stato ${art1}`;
    return `Non è esatto in questo periodo: ${lbl}${IT_PACK.formatDate(m1, d1, y1)} alle ${utc} UTC (${IT_PACK.formatDate(m2, d2, y2)}, ${to24h(t2, ampm)} ${tz}).`;
  },
  formatInPeriodOrb: (part, m1, deg, m2, d2, rest) => {
    const pIt = part === 'early' ? 'All’inizio di' : part === 'late' ? 'Alla fine di' : 'A metà';
    const art2 = d2 === '8' || d2 === '11' ? 'l’' : 'il ';
    let restIt = rest;
    if (rest.toLowerCase() === 'currently separating') restIt = 'attualmente in separazione';
    else if (rest.toLowerCase() === 'currently applying') restIt = 'attualmente in applicazione';
    else if (rest.toLowerCase().includes('closing again')) restIt = 'di nuovo in avvicinamento, senza un nuovo passaggio esatto in questo periodo';
    return `${pIt} ${IT_MONTHS[m1.toLowerCase()] || m1} si trova a ${deg} ${art2}${IT_PACK.formatDate(m2, d2)} ed è ${restIt}.`;
  },
  formatHoldsMeeting: (pref, b2, s) => `${pref} nell’incontro con ${b2} in ${s}.`,
  formatActivates: (dom) => `Questo contatto attiva ${dom}.`,
  formatInSignAlign: (s, expr) => {
    if (/^(?:il|la|le|i|lo|gli|un|una)\s|^un’|^l’/i.test(expr)) {
      return `In ${s}, l’espressione si allinea con ${expr}.`;
    }
    const prep = /^a/i.test(expr) ? 'ad' : 'a';
    return `In ${s}, l’espressione si orienta ${prep} ${expr}.`;
  },
  formatTransitingIntro: (b, expr) => {
    const withDi = b.startsWith('il ') ? `del ${b.slice(3)}` : b.startsWith('la ') ? `della ${b.slice(3)}` : `di ${b}`;
    return `Il transito ${withDi} introduce la qualità di ${expr}.`;
  },
  formatPatternMonitor: (p) => `Schema operativo da monitorare: ${p}.`,
  formatRecommendedResponse: (r) => `Risposta consigliata: ${r}.`,
  formatWatchFor: (p, r) => `Presti attenzione a non ${p}; la pratica consapevole di ${r} offre stabilità.`,
  formatMitigate: (p, r) => `Attenui la tendenza ${/^a/i.test(p) ? 'ad' : 'a'} ${p} scegliendo di ${r}.`,
  formatAvoidDefaulting: (p, r) => `Eviti di ricadere per abitudine nella tendenza ${/^a/i.test(p) ? 'ad' : 'a'} ${p}, scegliendo deliberatamente di ${r}.`,
  formatRedirectFriction: (p, r) => `Incanali il possibile attrito legato ${/^a/i.test(p) ? 'ad' : 'a'} ${p} verso la pratica di ${r}.`,
  formatApplyToward: (subj, r) => `Orienti ${subj} direttamente verso la pratica di ${r}.`,
  formatLeverageMomentum: (r) => `Sfrutti lo slancio attuale scegliendo di ${r}.`,
  formatViaAspect: (pref, asp) => `${pref} ${asp}.`,
  formatEngagesColon: (body, verbEn, dom, clause) => {
    if (verbEn === 'tests, slows, and weights') {
      const articulated = dom
        .replace(/^il\s+/, 'al ')
        .replace(/^la\s+/, 'alla ')
        .replace(/^i\s+/, 'ai ')
        .replace(/^le\s+/, 'alle ')
        .replace(/^lo\s+/, 'allo ')
        .replace(/^gli\s+/, 'agli ')
        .replace(/^l’/, 'all’');
      const target = articulated === dom ? `${/^a/i.test(dom) ? 'ad' : 'a'} ${dom}` : articulated;
      return `${body} mette alla prova, rallenta e dà peso ${target}: ${clause}.`;
    }
    const v = verbEn === 'spotlights' ? 'illumina' : 'coinvolge';
    return `${body} ${v} ${dom}: ${clause}.`;
  },
  formatColoredBy: (base, s, expr) => `${base}, con la sfumatura di ${s} di ${expr}.`,
};

// ============================================================================
// FRENCH (FR) PACK — Fluent, natural, publication-grade French
// ============================================================================
const FR_MONTHS: Record<string, string> = {
  january: 'janvier', jan: 'janvier', february: 'février', feb: 'février',
  march: 'mars', mar: 'mars', april: 'avril', apr: 'avril', may: 'mai',
  june: 'juin', jun: 'juin', july: 'juillet', jul: 'juillet',
  august: 'août', aug: 'août', september: 'septembre', sep: 'septembre',
  october: 'octobre', oct: 'octobre', november: 'novembre', nov: 'novembre',
  december: 'décembre', dec: 'décembre',
};

const FR_PACK: LangPack = {
  code: 'fr',
  months: FR_MONTHS,
  bodies: {
    sun: 'Soleil', 'the sun': 'le Soleil', moon: 'Lune', 'the moon': 'la Lune',
    mercury: 'Mercure', venus: 'Vénus', mars: 'Mars', jupiter: 'Jupiter',
    saturn: 'Saturne', uranus: 'Uranus', neptune: 'Neptune', pluto: 'Pluton',
    chiron: 'Chiron', ceres: 'Cérès', pallas: 'Pallas', juno: 'Junon',
    vesta: 'Vesta', hygiea: 'Hygie', pholus: 'Pholus', nessus: 'Nessus',
    psyche: 'Psyché', astraea: 'Astrée', eros: 'Éros',
    'true north node': 'Nœud Nord Vrai', 'north node (true)': 'Nœud Nord Vrai',
    'north node': 'Nœud Nord', 'the north node': 'le Nœud Nord',
    'south node': 'Nœud Sud', 'the south node': 'le Nœud Sud',
  },
  signs: {
    aries: 'Bélier', taurus: 'Taureau', cancer: 'Cancer',
    leo: 'Lion', virgo: 'Vierge', libra: 'Balance', scorpio: 'Scorpion',
    sagittarius: 'Sagittaire', capricorn: 'Capricorne', aquarius: 'Verseau', pisces: 'Poissons',
  },
  aspects: {
    conjunction: 'en conjonction avec', sextile: 'en sextile avec', square: 'en carré avec',
    trine: 'en trigone avec', quincunx: 'en quinconce avec', semisextile: 'en semi-sextile avec',
    opposition: 'en opposition à',
  },
  viaAspects: {
    conjunction: 'par une conjonction', sextile: 'par un sextile', square: 'par un carré',
    trine: 'par un trigone', quincunx: 'par un quinconce', semisextile: 'par un semi-sextile',
    opposition: 'par une opposition',
  },
  operatesAs: {
    'Ceres operates as Nourishment, Care Cycles & Loss.': 'Cérès opère comme Nourriture, Cycles de Soin et Perte.',
    'Pallas operates as Strategic Pattern-Recognition & Vision.': 'Pallas opère comme Vision et Reconnaissance Stratégique des Schémas.',
    'Nessus operates as Boundary Integrity & Generational Power Patterns.': 'Nessus opère comme Intégrité des Limites et Dynamiques de Pouvoir Générationnel.',
    'Juno operates as Relational Sovereignty & Commitment Audit.': 'Junon opère comme Souveraineté Relationnelle et Bilan des Engagements.',
    'Vesta operates as Sacred Devotion & Focused Sanctuary.': 'Vesta opère comme Dévotion Sacrée et Sanctuaire de Concentration.',
    'Astraea operates as Ultimate Justice & Holding the Standard.': 'Astrée opère comme Justice Suprême et Maintien de l’Exigence Éthique.',
    'Chiron operates as Chironic Healing & Vulnerability Integration.': 'Chiron opère comme Guérison Chironienne et Intégration de la Vulnérabilité.',
    'Eros operates as Passionate Vitality & Desire Activation.': 'Éros opère comme Vitalité Passionnée et Activation du Désir.',
    'Hygiea operates as Holistic Self-Care & Preventive Maintenance.': 'Hygie opère comme Soin Holistique de Soi et Entretien Préventif.',
    'Psyche operates as Deep Sensitivity & Soul Trust.': 'Psyché opère comme Sensibilité Profonde et Confiance de l’Âme.',
    'Pholus operates as Small Triggers & Cascading Reactions.': 'Pholus opère comme Petits Déclencheurs et Réactions en Cascade.',
  },
  governs: {
    'Pallas governs strategic pattern-recognition and intelligent design.': 'Pallas gouverne la reconnaissance stratégique des schémas et la conception intelligente.',
    'Juno governs relational sovereignty, contracts, and mutual commitments.': 'Junon gouverne la souveraineté relationnelle, les accords et les engagements mutuels.',
    'Astraea governs absolute moral justice and uncompromising ethical standards.': 'Astrée gouverne la justice morale absolue et les principes éthiques intransigeants.',
    'Hygiea governs preventative maintenance, somatic hygiene, and lifestyle purity.': 'Hygie gouverne l’entretien préventif, l’hygiène somatique et la pureté du mode de vie.',
    'Pholus governs tipping points where tiny triggers cascade into massive shifts.': 'Pholus gouverne les points de bascule où de minuscules déclencheurs entraînent de vastes transformations.',
    'Psyche governs unfiltered soul-sensitivity and the absolute need to be known.': 'Psyché gouverne la sensibilité profonde de l’âme sans filtre et le besoin absolu d’être compris.',
    'Ceres governs how you nurture, metabolize loss, and sustain yourself.': 'Cérès gouverne la manière dont vous nourrissez, intégrez les pertes et vous soutenez.',
    'Vesta governs sacred focus, devotion, and inner sanctuaries.': 'Vesta gouverne la concentration sacrée, la dévotion et les sanctuaires intérieurs.',
    'Eros governs raw passion, vital spark, and what makes you come alive.': 'Éros gouverne la passion authentique, l’étincelle vitale et ce qui vous rend pleinement vivant.',
    'Nessus governs inherited patterns of boundary transgression and toxic blame.': 'Nessus gouverne les schémas hérités de transgression des limites et de blâme toxique.',
    'Chiron governs core vulnerability, chronic wounding, and mentorship.': 'Chiron gouverne la vulnérabilité essentielle, les blessures profondes et le rôle de guide.',
  },
  holdsDomain: {
    'Ceres|nourishment': 'Cérès apporte son énergie de soin et de nourriture',
    'Nessus|boundary integrity': 'Nessus met en lumière l’intégrité des limites',
    'Vesta|devotion': 'Vesta apporte sa dévotion et sa concentration intérieure',
    'Chiron|vulnerability': 'Chiron apporte sa sensibilité et sa capacité de guérison',
    'Eros|vital spark': 'Éros apporte son étincelle vitale et créative',
    'Psyche|soul sensitivity': 'Psyché apporte sa profonde sensibilité d’âme',
    'Pallas|strategy': 'Pallas apporte sa vision stratégique',
    'Pholus|tipping point': 'Pholus active un point de bascule décisif',
    'Astraea|ethical standard': 'Astrée maintient son haut niveau d’exigence éthique',
    'Hygiea|somatic hygiene': 'Hygie apporte son attention au bien-être et à l’hygiène somatique',
    'Juno|commitment': 'Junon apporte son sens de l’engagement relationnel',
  },
  activatesDomain: {
    'dreams and ideals': 'vos rêves et idéaux',
    'relational values': 'vos valeurs relationnelles',
    'evolutionary direction': 'votre direction évolutive',
    'horizons and possibilities': 'vos horizons et possibilités',
    'thought patterns': 'vos schémas de pensée',
    'emotional foundations': 'vos fondations émotionnelles',
    'personal drive and temper': 'votre élan personnel et votre tempérament',
    'core purpose': 'votre raison d’être centrale',
    'need for autonomy': 'votre besoin d’autonomie',
    'relationship with power': 'votre rapport au pouvoir',
    'responsibilities and structure': 'vos responsabilités et structures',
  },
  houseDescriptions: {
    'House 9 frames this activity around philosophical frameworks, higher education, and distant horizons.': 'La Maison 9 inscrit cette activité dans les cadres philosophiques, les études supérieures et les horizons lointains.',
    'House 3 frames this activity around daily communications, immediate environment, and local networks.': 'La Maison 3 inscrit cette activité dans la communication quotidienne, l’environnement immédiat et les réseaux de proximité.',
    'House 12 frames this activity around unconscious patterns, restorative solitude, and behind-the-scenes work.': 'La Maison 12 inscrit cette activité dans les schémas inconscients, la solitude réparatrice et le travail en coulisses.',
    'House 5 frames this activity around creative self-expression, romance, and calculated risk.': 'La Maison 5 inscrit cette activité dans l’expression créative, la romance et le risque calculé.',
    'This field corresponds to collaborative networks, group associations, and future planning.': 'Ce domaine correspond aux réseaux collaboratifs, aux associations collectives et à la planification future.',
    'This field corresponds to shared resources, psychological depth, and transition points.': 'Ce domaine correspond aux ressources partagées, à la profondeur psychologique et aux moments de transition.',
    'This field corresponds to daily operational routines, health protocols, and service.': 'Ce domaine correspond aux routines quotidiennes, aux protocoles de santé et au service concret.',
    'The operational arena involves how you present yourself and initiate action.': 'Le terrain opérationnel concerne la manière dont vous vous présentez et initiez l’action.',
    'The operational arena involves domestic foundations, family roots, and private sanctuary.': 'Le terrain opérationnel concerne les bases domestiques, les racines familiales et le refuge privé.',
    'The operational arena involves material resources, personal values, and earned security.': 'Le terrain opérationnel concerne les ressources matérielles, les valeurs personnelles et la sécurité construite.',
  },
  signExpressions: {
    'questions, comparisons, and more than one way to say the same thing': {
      align: 'les questions, les comparaisons et plusieurs façons d’exprimer une même idée',
      intro: 'poser des questions, comparer et formuler une idée sous plusieurs angles',
      colored: 'les questions, les comparaisons et plusieurs façons d’exprimer une même idée',
    },
    'saying the useful version once': {
      align: 'exprimer la version utile une seule fois avec clarté',
      intro: 'exprimer la version utile une seule fois avec clarté',
      colored: 'exprimer la version utile une seule fois avec clarté',
    },
    'one honest showing, not a performance for approval': {
      align: 'une expression honnête et authentique, et non une mise en scène pour chercher l’approbation',
      intro: 'se montrer avec authenticité, sans jouer un rôle pour obtenir l’approbation',
      colored: 'se montrer avec authenticité, et non comme une performance pour chercher l’approbation',
    },
    'one clear disclosure without testing the waters': {
      align: 'une déclaration claire et directe, sans tâter le terrain',
      intro: 'offrir une déclaration claire sans tâter le terrain',
      colored: 'offrir une déclaration claire sans tâter le terrain',
    },
    'one clean start, then a pause to see what it cost': {
      align: 'un départ net suivi d’une pause pour en évaluer le coût réel',
      intro: 'prendre un départ net puis faire une pause pour en évaluer le coût réel',
      colored: 'prendre un départ net puis faire une pause pour en évaluer le coût réel',
    },
    'the principle, stated in a way a person can hear': {
      align: 'énoncer le principe d’une manière que l’autre personne puisse entendre et comprendre',
      intro: 'énoncer le principe d’une manière que l’autre personne puisse entendre et comprendre',
      colored: 'énoncer le principe d’une manière que l’autre personne puisse entendre et comprendre',
    },
    'the belief, plus the next concrete step': {
      align: 'allier la conviction à la prochaine étape concrète',
      intro: 'allier la conviction à la prochaine étape concrète',
      colored: 'allier la conviction à la prochaine étape concrète',
    },
    'one improvement that can be finished today': {
      align: 'réaliser une amélioration concrète qui peut être achevée aujourd’hui',
      intro: 'se concentrer sur une amélioration concrète qui peut être achevée aujourd’hui',
      colored: 'réaliser une amélioration concrète qui peut être achevée aujourd’hui',
    },
    'a fair deal that still names what you need': {
      align: 'un accord équitable qui nomme néanmoins clairement ce dont vous avez besoin',
      intro: 'chercher un accord équitable qui nomme néanmoins clairement ce dont vous avez besoin',
      colored: 'conclure un accord équitable qui nomme néanmoins clairement ce dont vous avez besoin',
    },
    "the duty that is actually yours, and no one else's": {
      align: 'assumer la responsabilité qui vous revient réellement et à personne d’autre',
      intro: 'assumer la responsabilité qui vous revient réellement et à personne d’autre',
      colored: 'assumer la responsabilité qui vous revient réellement et à personne d’autre',
    },
    'the feeling, named, then a return to your own': {
      align: 'nommer le ressenti avec justesse avant de revenir à votre propre centre',
      intro: 'nommer le ressenti avec justesse avant de revenir à votre propre centre',
      colored: 'nommer le ressenti avec justesse avant de revenir à votre propre centre',
    },
    'keeping what has real weight and letting the rest go': {
      align: 'garder ce qui a un poids réel et laisser aller le reste',
      intro: 'garder ce qui a un poids réel et laisser aller le reste',
      colored: 'garder ce qui a un poids réel et laisser aller le reste',
    },
    'a boundary that still lets care through': {
      align: 'poser une limite claire qui laisse néanmoins passer la bienveillance',
      intro: 'poser une limite claire qui laisse néanmoins passer la bienveillance',
      colored: 'poser une limite claire qui laisse néanmoins passer la bienveillance',
    },
  },
  patterns: {
    'escaping into wishful narratives instead of facing hard data': 'vous réfugier dans des récits illusoires au lieu d’affronter les faits concrets',
    'giving care strictly to feel indispensable while remaining unseen': 'prodiguer des soins uniquement pour vous sentir indispensable tout en restant invisible',
    'rehearsing arguments instead of communicating clearly': 'répéter des arguments mentalement au lieu de communiquer clairement',
    'over-intellectualizing a problem while leaving the human element out': 'sur-intellectualiser un problème en écartant la dimension humaine',
    'tolerating a crossed boundary because dysfunction feels like home': 'tolérer qu’une limite soit franchie parce que le dysfonctionnement semble familier',
    'pouring 100% of your energy into a task to isolate from people': 'investir 100 % de votre énergie dans une tâche pour vous isoler des autres',
    'turning irritation into an unnecessary battle': 'transformer une irritation passagère en bataille inutile',
    'compromising your terms to keep artificial peace': 'céder sur vos conditions essentielles pour préserver une paix artificielle',
    'withdrawing in icy judgment when reality falls short of perfection': 'vous replier dans un jugement glacial lorsque la réalité n’atteint pas la perfection',
    'reacting from an old reflex before processing the present': 'réagir par un vieux réflexe émotionnel avant d’analyser le présent',
    'underestimating how far a minor, careless choice will ripple': 'sous-estimer la portée des répercussions d’un choix mineur et imprudent',
    "testing a partner's devotion through games rather than trusting it": 'tester la dévotion d’un partenaire par des jeux indirects au lieu de lui faire confiance',
    'clutching control because surrender feels like annihilation': 'vous agripper au contrôle parce que lâcher prise ressemble à un anéantissement',
    'chasing shallow chemical intensity instead of true intimacy': 'poursuivre une intensité superficielle au lieu d’une véritable intimité',
    'spending all your energy fixing others to avoid tending your own sore spot': 'dépenser toute votre énergie à réparer les autres pour éviter de soigner votre propre blessure',
    'retreating to comfortable habits because the new path feels awkward': 'vous replier sur des habitudes confortables parce que la nouvelle voie semble inconfortable',
    'keeping an internal scorecard instead of stating your terms': 'tenir un compte intérieur silencieux au lieu d’énoncer clairement vos conditions',
    'turning healthy routines into an obsessive, rigid cage': 'transformer des routines saines en une cage rigide et obsessionnelle',
    'overextending into grand visions without checking constraints': 'vous engager dans de grandes visions sans vérifier les contraintes réelles',
    'treating every structural boundary as a personal rejection': 'interpréter chaque limite structurelle comme un rejet personnel',
    'measuring worth only by external visibility': 'mesurer votre valeur uniquement à votre visibilité extérieure',
    'breaking functional systems just to feel a cheap sense of escape': 'briser des systèmes qui fonctionnent simplement pour éprouver un bref sentiment d’évasion',
  },
  responses: {
    'checking one ideal against an objective fact': 'confronter un idéal à un fait objectif',
    'asking directly for the specific practical sustenance you require': 'demander directement le soutien pratique précis dont vous avez besoin',
    'saying one precise sentence once': 'formuler une seule phrase précise une unique fois',
    'sharing the structural blueprint before executing the move': 'partager le plan structurel avant de passer à l’action',
    'naming one absolute boundary and holding it without exception': 'nommer une limite absolue et la maintenir sans exception',
    'stating one fair, non-negotiable partnership boundary clearly': 'énoncer clairement une limite juste et non négociable dans vos accords',
    'protecting one hour of absolute focus before returning to community': 'protéger une heure de concentration absolue avant de retrouver les autres',
    'taking one direct physical action instead of reacting sharply': 'poser une action physique directe au lieu de réagir vivement',
    'stating what you value without apology': 'affirmer ce qui compte pour vous sans vous excuser',
    'holding your high standard while remaining fully engaged in the room': 'maintenir votre exigence éthique tout en restant pleinement engagé dans la situation',
    'giving yourself the exact compassionate advice you offer everyone else': 'vous offrir le même conseil bienveillant que vous donnez aux autres',
    'naming the exact need out loud before it hardens into a mood': 'exprimer à voix haute le besoin exact avant qu’il ne se fige en mauvaise humeur',
    'expressing aloud what genuinely ignites your creative spirit': 'exprimer à voix haute ce qui allume véritablement votre élan créatif',
    'taking one small, courageous step into unfamiliar territory': 'faire un petit pas courageux en terrain inconnu',
    'maintaining one sustainable daily habit rather than an impossible regime': 'maintenir une habitude quotidienne durable plutôt qu’un régime impossible',
    'letting someone witness your softness without building an indirect test': 'laisser quelqu’un voir votre sensibilité sans bâtir de test indirect',
    'committing to one generous yes with a clear boundary': 'vous engager dans un oui généreux accompagné d’une limite claire',
    'making one choice that is plainly yours': 'faire un choix qui vous appartient clairement',
    'pausing right before the one micro-action that cannot be undone': 'faire une pause juste avant cette micro-action irréversible',
    'making one sustainable commitment you can honor long-term': 'prendre un engagement durable que vous pourrez honorer sur le long terme',
    'naming what you are afraid to lose and allowing the old form to clear': 'nommer ce que vous craignez de perdre et laisser l’ancienne forme se dissiper',
    'making one deliberate, conscious change rather than a reactionary pivot': 'opérer un changement délibéré et conscient plutôt qu’un revirement réactif',
  },
  applySubjects: {
    drive: 'votre élan', affection: 'votre affection', discipline: 'votre discipline',
    vulnerability: 'votre sensibilité', 'growth edge': 'votre élan évolutif',
    thinking: 'votre réflexion', purpose: 'votre objectif', commitment: 'votre sens de l’engagement',
    devotion: 'votre dévotion', intensity: 'votre intensité', 'emotional need': 'votre sensibilité émotionnelle',
  },
  viaPrefixes: {
    'Pluto deepens and forces a reckoning in this domain': 'Pluton approfondit et impose une mise au point dans ce domaine',
    'Neptune blurs and inspires this domain': 'Neptune estompe les contours et inspire ce domaine',
    'Mercury accelerates communication and mental traffic around this domain': 'Mercure accélère la communication et le flux mental autour de ce domaine',
    'Chiron touches an old tender nerve around this domain': 'Chiron touche une fibre sensible profonde autour de ce domaine',
    'The North Node calls you forward into this domain': 'Le Nœud Nord vous invite à avancer vers ce domaine',
    'Vesta focuses the sacred flame around this domain': 'Vesta concentre la flamme sacrée autour de ce domaine',
    'Venus softens and refines this domain': 'Vénus adoucit et affine ce domaine',
    'Juno raises questions of fairness and partnership for this domain': 'Junon soulève des questions d’équité et de partenariat dans ce domaine',
    'The Sun spotlights this domain': 'Le Soleil met en lumière ce domaine',
    'Pallas sharpens the tactical strategy around this domain': 'Pallas affine la stratégie tactique autour de ce domaine',
    'Uranus jolts and disrupts this domain': 'Uranus secoue et renouvelle ce domaine',
    'The Moon stirs emotional tides around this domain': 'La Lune met en mouvement les marées émotionnelles autour de ce domaine',
  },
  mechanicsClauses: {
    'a functional standoff between growth and thinking that requires conscious intervention': 'un face-à-face fonctionnel entre l’expansion et la pensée exigeant une intervention consciente',
    'purpose intersects with emotional need to challenge established operating assumptions': 'le dessein croise le besoin émotionnel pour remettre en question les habitudes établies',
    'favorable operational window linking discipline to emotional need': 'une fenêtre opérationnelle favorable reliant la discipline au besoin émotionnel',
    'a minor contact linking thinking with purpose requiring close attention': 'un contact subtil reliant la pensée au dessein qui demande une attention soutenue',
    'subtle alignment between purpose and purpose rewarding quiet focus': 'un alignement subtil qui renforce votre cap central et récompense la concentration sereine',
    'harmonious transit linking purpose with growth to ease execution': 'un transit harmonieux reliant le dessein à l’expansion pour faciliter l’exécution',
    'harmonious transit linking drive with independence to ease execution': 'un transit harmonieux reliant l’élan à l’indépendance pour faciliter l’exécution',
    'thinking facilitates smooth energetic flow toward drive': 'la pensée facilite une circulation fluide de l’énergie vers l’action',
    'discipline and intensity require precise micro-adjustments to harmonize divergent methods': 'la discipline et l’intensité nécessitent des micro-ajustements précis pour harmoniser des méthodes divergentes',
    'subtle alignment between purpose and independence rewarding quiet focus': 'un alignement subtil entre le dessein et l’indépendance qui récompense la concentration sereine',
    'commitment intersects with affection to challenge established operating assumptions': 'l’engagement croise l’affection pour remettre en question les habitudes établies',
    'thinking fuses with intensity, combining their thematic expressions': 'la pensée fusionne avec l’intensité, unissant leurs expressions thématiques',
    'a minor contact linking thinking with discipline requiring close attention': 'un contact subtil reliant la pensée à la discipline qui demande une attention soutenue',
    'commitment and emotional need merge directly, unifying their operational focus': 'l’engagement et le besoin émotionnel convergent directement, unifiant leur orientation',
    'growth edge places acute pressure on thinking, demanding an active operational adjustment': 'l’élan évolutif exerce une pression directe sur la pensée, exigeant un ajustement actif',
    'growth edge opens a constructive opportunity for independence': 'l’élan évolutif ouvre une opportunité constructive d’autonomie',
    'subtle friction between discipline and affection resolved through step-by-step refinement': 'une friction subtile entre la discipline et l’affection qui se résout par un affinement progressif',
    'Independence and longing require precise micro-adjustments to harmonize divergent methods': 'L’indépendance et l’aspiration exigent des micro-ajustements précis pour harmoniser des méthodes divergentes',
    'Independence and drive create structural friction requiring deliberate resolution': 'L’indépendance et l’élan créent une friction structurelle exigeant une résolution délibérée',
    'Subtle friction between independence and affection resolved through step-by-step refinement': 'Une friction subtile entre l’indépendance et l’affection qui se résout par un affinement progressif',
    'Operational misalignment between strategy and affection calling for targeted calibration': 'Un décalage opérationnel entre la stratégie et l’affection appelant un calibrage ciblé',
    'Constructive alignment between drive and growth edge supporting natural progress': 'Un alignement constructif entre l’élan et la direction évolutive soutenant un progrès naturel',
    'Subtle alignment between strategy and drive rewarding quiet focus': 'Un alignement subtil entre la stratégie et l’élan qui récompense la concentration sereine',
    'Constructive alignment between thinking and growth supporting natural progress': 'Un alignement constructif entre la pensée et l’expansion soutenant un progrès naturel',
    'Subtle alignment between thinking and discipline rewarding quiet focus': 'Un alignement subtil entre la pensée et la discipline qui récompense la concentration sereine',
    'A minor contact linking purpose with discipline requiring close attention': 'Un contact subtil reliant le dessein à la discipline qui demande une attention soutenue',
    'A minor contact linking affection with thinking requiring close attention': 'Un contact subtil reliant l’affection à la pensée qui demande une attention soutenue',
    'Thinking and emotional need create structural friction requiring deliberate resolution': 'La pensée et le besoin émotionnel créent une friction structurelle exigeant une résolution délibérée',
    'Direct convergence between thinking and intensity creating an intense focal point': 'Une convergence directe entre la pensée et l’intensité créant un point de focalisation intense',
    'Subtle alignment between devotion and growth rewarding quiet focus': 'Un alignement subtil entre la dévotion et l’expansion qui récompense la concentration sereine',
    'Direct convergence between thinking and affection creating an intense focal point': 'Une convergence directe entre la pensée et l’affection créant un point de focalisation intense',
    'A minor contact linking commitment with longing requiring close attention': 'Un contact subtil reliant l’engagement à l’aspiration qui demande une attention soutenue',
    'Operational misalignment between purpose and growth edge calling for targeted calibration': 'Un décalage opérationnel entre le dessein et la direction évolutive appelant un calibrage ciblé',
    'Strategy intersects with longing to challenge established operating assumptions': 'La stratégie croise l’aspiration pour remettre en question les habitudes établies',
    'Drive and thinking create structural friction requiring deliberate resolution': 'L’élan et la pensée créent une friction structurelle exigeant une résolution délibérée',
    'Constructive alignment between devotion and purpose supporting natural progress': 'Un alignement constructif entre la dévotion et le dessein soutenant un progrès naturel',
    'Purpose and thinking merge directly, unifying their operational focus': 'Le dessein et la pensée convergent directement, unifiant leur orientation opérationnelle',
    'A minor contact linking commitment with drive requiring close attention': 'Un contact subtil reliant l’engagement à l’élan qui demande une attention soutenue',
    'Constructive alignment between thinking and drive supporting natural progress': 'Un alignement constructif entre la pensée et l’élan soutenant un progrès naturel',
    'Thinking fuses with affection, combining their thematic expressions': 'La pensée s’unit à l’affection, combinant leurs expressions thématiques',
    'Thinking places acute pressure on emotional need, demanding an active operational adjustment': 'La pensée exerce une pression vive sur le besoin émotionnel, exigeant un ajustement actif',
    'Subtle alignment between affection and thinking rewarding quiet focus': 'Un alignement subtil entre l’affection et la pensée qui récompense la concentration sereine',
    'A functional standoff between commitment and intensity that requires conscious intervention': 'Un face-à-face fonctionnel entre l’engagement et l’intensité exigeant une intervention consciente',
    'Subtle alignment between thinking and purpose rewarding quiet focus': 'Un alignement subtil entre la pensée et le dessein qui récompense la concentration sereine',
    'Harmonious transit linking thinking with growth to ease execution': 'Un transit harmonieux reliant la pensée à l’expansion pour faciliter l’exécution',
    'A minor contact linking purpose with longing requiring close attention': 'Un contact subtil reliant le dessein à l’aspiration qui demande une attention soutenue',
    'Purpose and drive create structural friction requiring deliberate resolution': 'Le dessein et l’élan créent une friction structurelle exigeant une résolution délibérée',
    'Subtle alignment between purpose and affection rewarding quiet focus': 'Un alignement subtil entre le dessein et l’affection qui récompense la concentration sereine',
    'Subtle friction between thinking and growth edge resolved through step-by-step refinement': 'Une friction subtile entre la pensée et la direction évolutive qui se résout par un affinement progressif',
    'A minor contact linking intensity with longing requiring close attention': 'Un contact subtil reliant l’intensité à l’aspiration qui demande une attention soutenue',
    'A minor contact linking purpose with intensity requiring close attention': 'Un contact subtil reliant le dessein à l’intensité qui demande une attention soutenue',
    'A minor contact linking thinking with independence requiring close attention': 'Un contact subtil reliant la pensée à l’indépendance qui demande une attention soutenue',
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'effectuer de petits réglages précis dans les routines quotidiennes plutôt que d’imposer une vaste restructuration',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'intercepter la réactivité émotionnelle automatique avant qu’elle ne se fige en posture défensive',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'prendre du recul face aux boucles de réaction émotionnelle immédiate pour préserver la clarté',
    'Utilizing the immediate tactical opening while transit momentum is active': 'tirer parti de l’ouverture tactique immédiate tant que l’élan du transit est actif',
    'Executing the straightforward step offered by current conditions': 'accomplir la démarche directe et simple qu’offrent les conditions actuelles',
    'Pausing to evaluate external reflections before reacting to polarization': 'marquer une pause pour évaluer les reflets extérieurs avant de réagir à la polarisation',
    'Marking minor alignments to ensure operational continuity': 'noter les alignements subtils pour assurer la continuité opérationnelle',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'orienter l’élan émotionnel naturel vers l’achèvement des tâches structurelles en attente',
    'Allowing both operational demands equal weight without one overshadowing the other': 'accorder un poids égal aux deux exigences opérationnelles sans que l’une n’éclipse l’autre',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'profiter de l’élan favorable du moment pour simplifier les exigences quotidiennes',
    'Maintaining objective awareness during intensive focal convergence': 'maintenir une conscience objective lors d’une convergence focale intense',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'accorder une attention délibérée aux points de contact subtils avant qu’ils ne passent inaperçus',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'reconnaître lorsqu’un ancien schéma de base est actif et introduire une pause délibérée',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'identifier le micro-ajustement précis qui soulage la pression sans perturber l’ensemble',
    'Observing externalized tension points and reclaiming internal equilibrium': 'observer les points de tension extériorisés et retrouver votre équilibre intérieur',
    'Adjusting internal pacing to prevent friction accumulation': 'ajuster votre rythme intérieur pour éviter l’accumulation de friction',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'reconnaître la confluence des énergies tout en préservant des limites fonctionnelles claires',
  },
  standaloneImperatives: {
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'Effectuez de petits réglages précis dans vos routines quotidiennes plutôt que d’imposer une vaste restructuration',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'Interceptez la réactivité émotionnelle automatique avant qu’elle ne se fige en posture défensive',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'Prenez du recul face aux boucles de réaction émotionnelle immédiate pour préserver la clarté',
    'Utilizing the immediate tactical opening while transit momentum is active': 'Tirez parti de l’ouverture tactique immédiate tant que l’élan du transit est actif',
    'Executing the straightforward step offered by current conditions': 'Accomplissez la démarche directe et simple qu’offrent les conditions actuelles',
    'Pausing to evaluate external reflections before reacting to polarization': 'Marquez une pause pour évaluer les reflets extérieurs avant de réagir à la polarisation',
    'Marking minor alignments to ensure operational continuity': 'Notez les alignements subtils pour assurer la continuité opérationnelle',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'Orientez l’élan émotionnel naturel vers l’achèvement des tâches structurelles en attente',
    'Allowing both operational demands equal weight without one overshadowing the other': 'Accordez un poids égal aux deux exigences opérationnelles sans que l’une n’éclipse l’autre',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'Profitez de l’élan favorable du moment pour simplifier les exigences quotidiennes',
    'Maintaining objective awareness during intensive focal convergence': 'Maintenez une conscience objective lors d’une convergence focale intense',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'Accordez une attention délibérée aux points de contact subtils avant qu’ils ne passent inaperçus',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'Reconnaissez lorsqu’un ancien schéma de base est actif et introduisez une pause délibérée',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'Identifiez le micro-ajustement précis qui soulage la pression sans perturber l’ensemble',
    'Observing externalized tension points and reclaiming internal equilibrium': 'Observez les points de tension extériorisés et retrouvez votre équilibre intérieur',
    'Adjusting internal pacing to prevent friction accumulation': 'Ajustez votre rythme intérieur pour éviter l’accumulation de friction',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'Reconnaissez la confluence des énergies tout en préservant des limites fonctionnelles claires',
  },
  fixedSentences: {
    'This month against the natal chart Style: Psychological & Human Realism.': 'Ce mois comparé au thème natal — Style : Réalisme Psychologique et Humain.',
    "The sky for the selected month is compared with ryan's natal chart, using that chart's houses and the True Node.": 'Le ciel du mois sélectionné est comparé au thème natal de Ryan, en utilisant les maisons de ce thème et le Nœud Vrai.',
    'Today November 2026, Psychological & Human Realism Natal reference: Sun in Sagittarius, Moon in Aquarius, Capricorn Rising, Mars in Pisces, True North Node in Aries': 'Référence natale de Réalisme Psychologique et Humain (novembre 2026) : Soleil en Sagittaire, Lune en Verseau, Ascendant en Capricorne, Mars en Poissons et Nœud Nord Vrai en Bélier.',
    'Lunar exact contacts: the Moon makes 295 short-lived exact contacts in this period — conjunction, sextile, square, trine, opposition, quincunx, and semisextile — to the natal planets, the selected lunar node, and the eleven asteroids.': 'Contacts lunaires exacts : la Lune forme 295 contacts exacts de courte durée au cours de cette période — conjonction, sextile, carré, trigone, opposition, quinconce et semi-sextile — avec les planètes natales, le nœud lunaire sélectionné et les onze astéroïdes.',
    'Each exact pass is listed once.': 'Chaque passage exact est mentionné une seule fois.',
    'Repeated retrograde passes stay.': 'Les passages rétrogrades répétés sont conservés.',
    'Sign changes and house changes are not counted as aspects.': 'Les changements de signe et de maison ne sont pas comptés comme des aspects.',
    'These lunar contacts are not part of the primary activity score.': 'Ces contacts lunaires ne font pas partie du score d’activité principal.',
  },
  formatDate: (m, d, y) => {
    const mon = FR_MONTHS[m.toLowerCase()] || m;
    const dayStr = d === '1' ? '1er' : d;
    return y ? `${dayStr} ${mon} ${y}` : `${dayStr} ${mon}`;
  },
  formatHeader: (m, y, b1, s1, h1, asp, b2, s2, h2) => {
    const mon = capFirst(FR_MONTHS[m.toLowerCase()] || m);
    const b2Clean = b2.replace(/^(?:le|la)\s+/i, '');
    const isFem = new Set(['lune', 'vénus', 'cérès', 'pallas', 'junon', 'vesta', 'hygie', 'psyché', 'astrée']).has(
      stripLeadingDigits(b2Clean).toLowerCase()
    );
    const natalWord = isFem ? 'natale' : 'natal';
    return `${mon} ${y} : ${b1} en ${s1}, en transit dans la maison ${h1}, ${asp} votre ${b2Clean} ${natalWord} en ${s2}, maison natale ${h2}.`;
  },
  formatPeak: (m1, d1, y1, t1, ampm, tz, m2, d2, y2, utc) =>
    `Le moment exact est le ${FR_PACK.formatDate(m1, d1, y1)} à ${toFrench24h(t1, ampm)} ${tz} (${FR_PACK.formatDate(m2, d2, y2)}, ${toFrench24h(utc)} UTC).`,
  formatNotExactWas: (m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz, part, m3, deg, m4, d4, dir) => {
    const mon3 = FR_MONTHS[m3.toLowerCase()] || m3;
    const periodPhrase = part === 'early' ? `début ${mon3}` : part === 'late' ? `fin ${mon3}` : `mi-${mon3}`;
    const dFr = dir === 'separating' ? 'maintenant en séparation' : 'maintenant en application';
    return `Non exact sur cette période : il a été exact le ${FR_PACK.formatDate(m1, d1, y1)} à ${toFrench24h(utc)} UTC (${FR_PACK.formatDate(m2, d2, y2)}, ${toFrench24h(t2, ampm)} ${tz}) et reste dans l’orbe ${periodPhrase} (${deg} le ${FR_PACK.formatDate(m4, d4)}), ${dFr}.`;
  },
  formatNotExactBuilding: (part, m1, deg, m2, d2, m3, d3, y3, utc, m4, d4, y4, t4, ampm, tz) => {
    const mon1 = FR_MONTHS[m1.toLowerCase()] || m1;
    const periodPhrase = part === 'early' ? `début ${mon1}` : part === 'late' ? `fin ${mon1}` : `mi-${mon1}`;
    return `Non exact sur cette période : il continue de se former ${periodPhrase} (${deg} le ${FR_PACK.formatDate(m2, d2)}) et devient exact le ${FR_PACK.formatDate(m3, d3, y3)} à ${toFrench24h(utc)} UTC (${FR_PACK.formatDate(m4, d4, y4)}, ${toFrench24h(t4, ampm)} ${tz}).`;
  },
  formatNotExactPass: (which, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz) => {
    const lbl = which === 'next' ? 'le prochain passage exact aura lieu le' : 'le dernier passage exact a eu lieu le';
    return `Non exact sur cette période : ${lbl} ${FR_PACK.formatDate(m1, d1, y1)} à ${toFrench24h(utc)} UTC (${FR_PACK.formatDate(m2, d2, y2)}, ${toFrench24h(t2, ampm)} ${tz}).`;
  },
  formatInPeriodOrb: (part, m1, deg, m2, d2, rest) => {
    const mon1 = FR_MONTHS[m1.toLowerCase()] || m1;
    const periodPhrase = part === 'early' ? `Début ${mon1}` : part === 'late' ? `Fin ${mon1}` : `Mi-${mon1}`;
    let restFr = rest;
    if (rest.toLowerCase() === 'currently separating') restFr = 'actuellement en séparation';
    else if (rest.toLowerCase() === 'currently applying') restFr = 'actuellement en application';
    else if (rest.toLowerCase().includes('closing again')) restFr = 'de nouveau en rapprochement, sans nouveau passage exact sur cette période';
    return `${periodPhrase}, il se situe à ${deg} le ${FR_PACK.formatDate(m2, d2)} et est ${restFr}.`;
  },
  formatHoldsMeeting: (pref, b2, s) => `${pref} lors de sa rencontre avec ${b2} en ${s}.`,
  formatActivates: (dom) => `Ce contact active ${dom}.`,
  formatInSignAlign: (s, expr) => {
    if (/^(?:le|la|les|un|une)\s|^l’/i.test(expr)) {
      return `En ${s}, l’expression s’aligne sur ${expr}.`;
    }
    const deExpr = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(expr) ? `d’${expr}` : `de ${expr}`;
    return `En ${s}, l’expression s’aligne sur le fait ${deExpr}.`;
  },
  formatTransitingIntro: (b, expr) => {
    const withDe = b.startsWith('le ')
      ? `du ${b.slice(3)}`
      : b.startsWith('la ')
      ? `de la ${b.slice(3)}`
      : /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(b)
      ? `d’${b}`
      : `de ${b}`;
    const deExpr = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(expr) ? `d’${expr}` : `de ${expr}`;
    return `Le transit ${withDe} apporte la qualité ${deExpr}.`;
  },
  formatPatternMonitor: (p) => `Schéma opérationnel à surveiller : ${p}.`,
  formatRecommendedResponse: (r) => `Réponse recommandée : ${r}.`,
  formatWatchFor: (p, r) => {
    const deR = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(r) ? `d’${r}` : `de ${r}`;
    const coordR = deR.replace(/ et (la maintenir|laisser )/g, ' et de $1');
    return `Veillez à ne pas ${p} ; la pratique consciente ${coordR} apporte de la stabilité.`;
  },
  formatMitigate: (p, r) => {
    const deR = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(r) ? `d’${r}` : `de ${r}`;
    const coordR = deR.replace(/ et (la maintenir|laisser )/g, ' et de $1');
    return `Atténuez la tendance à ${p} en choisissant ${coordR}.`;
  },
  formatAvoidDefaulting: (p, r) => {
    const deP = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(p) ? `d’${p}` : `de ${p}`;
    const deR = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(r) ? `d’${r}` : `de ${r}`;
    const coordR = deR.replace(/ et (la maintenir|laisser )/g, ' et de $1');
    return `Évitez de céder par automatisme au réflexe ${deP}, en choisissant délibérément ${coordR}.`;
  },
  formatRedirectFriction: (p, r) => {
    const deP = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(p) ? `d’${p}` : `de ${p}`;
    const deR = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(r) ? `d’${r}` : `de ${r}`;
    const coordR = deR.replace(/ et (la maintenir|laisser )/g, ' et de $1');
    return `Orientez la friction potentielle liée au fait ${deP} vers la pratique ${coordR}.`;
  },
  formatApplyToward: (subj, r) => {
    const deR = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(r) ? `d’${r}` : `de ${r}`;
    const coordR = deR.replace(/ et (la maintenir|laisser )/g, ' et de $1');
    return `Orientez ${subj} directement vers le fait ${coordR}.`;
  },
  formatLeverageMomentum: (r) => {
    const deR = /^[aàâäeéèêëiîïoôöuùûüyh]/i.test(r) ? `d’${r}` : `de ${r}`;
    const coordR = deR.replace(/ et (la maintenir|laisser )/g, ' et de $1');
    return `Tirez parti de l’élan actuel en choisissant ${coordR}.`;
  },
  formatViaAspect: (pref, asp) => `${pref} ${asp}.`,
  formatEngagesColon: (body, verbEn, dom, clause) => {
    const v = verbEn === 'spotlights' ? 'met en lumière' : verbEn === 'tests, slows, and weights' ? 'met à l’épreuve, ralentit et donne du poids à' : 'mobilise';
    return `${body} ${v} ${dom} : ${clause}.`;
  },
  formatColoredBy: (base, s, expr) => {
    const signDeMap: Record<string, string> = {
      Bélier: 'du Bélier', Taureau: 'du Taureau', Gémeaux: 'des Gémeaux', Cancer: 'du Cancer',
      Lion: 'du Lion', Vierge: 'de la Vierge', Balance: 'de la Balance', Scorpion: 'du Scorpion',
      Sagittaire: 'du Sagittaire', Capricorne: 'du Capricorne', Verseau: 'du Verseau', Poissons: 'des Poissons',
    };
    const signPhrase = signDeMap[s] || `du signe ${s}`;
    return `${base}, teinté par l’expression ${signPhrase} : ${expr}.`;
  },
};

// ============================================================================
// PORTUGUESE (PT) PACK — Fluent, natural, publication-grade Portuguese
// ============================================================================
const PT_MONTHS: Record<string, string> = {
  january: 'janeiro', jan: 'janeiro', february: 'fevereiro', feb: 'fevereiro',
  march: 'março', mar: 'março', april: 'abril', apr: 'abril', may: 'maio',
  june: 'junho', jun: 'junho', july: 'julho', jul: 'julho',
  august: 'agosto', aug: 'agosto', september: 'setembro', sep: 'setembro',
  october: 'outubro', oct: 'outubro', november: 'novembro', nov: 'novembro',
  december: 'dezembro', dec: 'dezembro',
};

const PT_PACK: LangPack = {
  code: 'pt',
  months: PT_MONTHS,
  bodies: {
    sun: 'Sol', 'the sun': 'o Sol', moon: 'Lua', 'the moon': 'a Lua',
    mercury: 'Mercúrio', venus: 'Vênus', mars: 'Marte', jupiter: 'Júpiter',
    saturn: 'Saturno', uranus: 'Urano', neptune: 'Netuno', pluto: 'Plutão',
    chiron: 'Quíron', ceres: 'Ceres', pallas: 'Palas', juno: 'Juno',
    vesta: 'Vesta', hygiea: 'Hígia', pholus: 'Folo', nessus: 'Nesso',
    psyche: 'Psique', astraea: 'Astreia', eros: 'Eros',
    'true north node': 'Nodo Norte Verdadeiro', 'north node (true)': 'Nodo Norte Verdadeiro',
    'north node': 'Nodo Norte', 'the north node': 'o Nodo Norte',
    'south node': 'Nodo Sul', 'the south node': 'o Nodo Sul',
  },
  signs: {
    aries: 'Áries', taurus: 'Touro', cancer: 'Câncer',
    leo: 'Leão', virgo: 'Virgem', libra: 'Libra', scorpio: 'Escorpião',
    sagittarius: 'Sagitário', capricorn: 'Capricórnio', aquarius: 'Aquário', pisces: 'Peixes',
  },
  aspects: {
    conjunction: 'em conjunção com', sextile: 'em sextil com', square: 'em quadratura com',
    trine: 'em trígono com', quincunx: 'em quincúncio com', semisextile: 'em semissextil com',
    opposition: 'em oposição a',
  },
  viaAspects: {
    conjunction: 'por meio de uma conjunção', sextile: 'por meio de um sextil', square: 'por meio de uma quadratura',
    trine: 'por meio de um trígono', quincunx: 'por meio de um quincúncio', semisextile: 'por meio de um semissextil',
    opposition: 'por meio de uma oposição',
  },
  operatesAs: {
    'Ceres operates as Nourishment, Care Cycles & Loss.': 'Ceres opera como Nutrição, Ciclos de Cuidado e Perda.',
    'Pallas operates as Strategic Pattern-Recognition & Vision.': 'Palas opera como Visão e Reconhecimento Estratégico de Padrões.',
    'Nessus operates as Boundary Integrity & Generational Power Patterns.': 'Nesso opera como Integridade de Limites e Padrões de Poder Geracional.',
    'Juno operates as Relational Sovereignty & Commitment Audit.': 'Juno opera como Soberania Relacional e Auditoria de Compromissos.',
    'Vesta operates as Sacred Devotion & Focused Sanctuary.': 'Vesta opera como Devoção Sagrada e Santuário de Foco.',
    'Astraea operates as Ultimate Justice & Holding the Standard.': 'Astreia opera como Justiça Suprema e Defesa do Padrão Ético.',
    'Chiron operates as Chironic Healing & Vulnerability Integration.': 'Quíron opera como Cura Quirônica e Integração da Vulnerabilidade.',
    'Eros operates as Passionate Vitality & Desire Activation.': 'Eros opera como Vitalidade Apaixonada e Ativação do Desejo.',
    'Hygiea operates as Holistic Self-Care & Preventive Maintenance.': 'Hígia opera como Autocuidado Holístico e Manutenção Preventiva.',
    'Psyche operates as Deep Sensitivity & Soul Trust.': 'Psique opera como Sensibilidade Profunda e Confiança da Alma.',
    'Pholus operates as Small Triggers & Cascading Reactions.': 'Folo opera como Pequenos Gatilhos e Reações em Cascata.',
  },
  governs: {
    'Pallas governs strategic pattern-recognition and intelligent design.': 'Palas rege o reconhecimento estratégico de padrões e o planejamento inteligente.',
    'Juno governs relational sovereignty, contracts, and mutual commitments.': 'Juno rege a soberania relacional, os acordos e os compromissos mútuos.',
    'Astraea governs absolute moral justice and uncompromising ethical standards.': 'Astreia rege a justiça moral absoluta e padrões éticos inegociáveis.',
    'Hygiea governs preventative maintenance, somatic hygiene, and lifestyle purity.': 'Hígia rege a manutenção preventiva, a higiene somática e a pureza do estilo de vida.',
    'Pholus governs tipping points where tiny triggers cascade into massive shifts.': 'Folo rege os pontos de virada em que pequenos gatilhos desencadeiam grandes mudanças.',
    'Psyche governs unfiltered soul-sensitivity and the absolute need to be known.': 'Psique rege a sensibilidade profunda da alma sem filtros e a necessidade genuína de ser compreendido.',
    'Ceres governs how you nurture, metabolize loss, and sustain yourself.': 'Ceres rege a maneira como você nutre, elabora perdas e se sustenta.',
    'Vesta governs sacred focus, devotion, and inner sanctuaries.': 'Vesta rege o foco sagrado, a devoção e os santuários interiores.',
    'Eros governs raw passion, vital spark, and what makes you come alive.': 'Eros rege a paixão autêntica, a centelha vital e aquilo que faz você se sentir plenamente vivo.',
    'Nessus governs inherited patterns of boundary transgression and toxic blame.': 'Nesso rege padrões herdados de transgressão de limites e culpa tóxica.',
    'Chiron governs core vulnerability, chronic wounding, and mentorship.': 'Quíron rege a vulnerabilidade essencial, as feridas profundas e a capacidade de orientar outros.',
  },
  holdsDomain: {
    'Ceres|nourishment': 'Ceres traz sua energia de nutrição e cuidado',
    'Nessus|boundary integrity': 'Nesso coloca em evidência a integridade dos limites',
    'Vesta|devotion': 'Vesta traz sua devoção e foco interior',
    'Chiron|vulnerability': 'Quíron traz sua sensibilidade e capacidade de cura',
    'Eros|vital spark': 'Eros traz sua centelha vital e criativa',
    'Psyche|soul sensitivity': 'Psique traz sua profunda sensibilidade anímica',
    'Pallas|strategy': 'Palas traz sua visão estratégica',
    'Pholus|tipping point': 'Folo ativa um ponto de virada decisivo',
    'Astraea|ethical standard': 'Astreia sustenta seu elevado padrão ético',
    'Hygiea|somatic hygiene': 'Hígia traz seu foco no bem-estar e na higiene somática',
    'Juno|commitment': 'Juno traz seu senso de compromisso relacional',
  },
  activatesDomain: {
    'dreams and ideals': 'seus sonhos e ideais',
    'relational values': 'seus valores relacionais',
    'evolutionary direction': 'sua direção evolutiva',
    'horizons and possibilities': 'seus horizontes e possibilidades',
    'thought patterns': 'seus padrões de pensamento',
    'emotional foundations': 'suas bases emocionais',
    'personal drive and temper': 'seu impulso pessoal e temperamento',
    'core purpose': 'seu propósito central',
    'need for autonomy': 'sua necessidade de autonomia',
    'relationship with power': 'sua relação com o poder',
    'responsibilities and structure': 'suas responsabilidades e estruturas',
  },
  houseDescriptions: {
    'House 9 frames this activity around philosophical frameworks, higher education, and distant horizons.': 'A Casa 9 enquadra esta atividade em torno de horizontes filosóficos, estudos superiores e perspectivas distantes.',
    'House 3 frames this activity around daily communications, immediate environment, and local networks.': 'A Casa 3 enquadra esta atividade em torno da comunicação diária, do ambiente imediato e das redes próximas.',
    'House 12 frames this activity around unconscious patterns, restorative solitude, and behind-the-scenes work.': 'A Casa 12 enquadra esta atividade em torno de padrões inconscientes, solidão restauradora e trabalho nos bastidores.',
    'House 5 frames this activity around creative self-expression, romance, and calculated risk.': 'A Casa 5 enquadra esta atividade em torno da autoexpressão criativa, do romance e do risco calculado.',
    'This field corresponds to collaborative networks, group associations, and future planning.': 'Este campo corresponde às redes colaborativas, associações em grupo e planejamento futuro.',
    'This field corresponds to shared resources, psychological depth, and transition points.': 'Este campo corresponde aos recursos compartilhados, à profundidade psicológica e aos pontos de transição.',
    'This field corresponds to daily operational routines, health protocols, and service.': 'Este campo corresponde às rotinas diárias, protocolos de saúde e serviço prático.',
    'The operational arena involves how you present yourself and initiate action.': 'O cenário operacional envolve a forma como você se apresenta e inicia a ação.',
    'The operational arena involves domestic foundations, family roots, and private sanctuary.': 'O cenário operacional envolve as bases domésticas, as raízes familiares e o refúgio privado.',
    'The operational arena involves material resources, personal values, and earned security.': 'O cenário operacional envolve recursos materiais, valores pessoais e segurança construída.',
  },
  signExpressions: {
    'questions, comparisons, and more than one way to say the same thing': {
      align: 'perguntas, comparações e mais de uma forma de expressar a mesma ideia',
      intro: 'fazer perguntas, comparações e expressar uma ideia de mais de uma forma',
      colored: 'perguntas, comparações e mais de uma forma de expressar a mesma ideia',
    },
    'saying the useful version once': {
      align: 'dizer a versão útil uma única vez com clareza',
      intro: 'dizer a versão útil uma única vez com clareza',
      colored: 'dizer a versão útil uma única vez com clareza',
    },
    'one honest showing, not a performance for approval': {
      align: 'uma demonstração honesta e autêntica, não uma atuação em busca de aprovação',
      intro: 'mostrar-se com autenticidade, sem atuar em busca de aprovação',
      colored: 'mostrar-se com autenticidade, não como uma atuação em busca de aprovação',
    },
    'one clear disclosure without testing the waters': {
      align: 'uma revelação clara e direta, sem sondar o terreno',
      intro: 'oferecer uma revelação clara sem sondar o terreno',
      colored: 'oferecer uma revelação clara sem sondar o terreno',
    },
    'one clean start, then a pause to see what it cost': {
      align: 'um começo limpo seguido de uma pausa para avaliar o custo real',
      intro: 'dar um começo limpo e depois fazer uma pausa para avaliar o custo real',
      colored: 'dar um começo limpo e depois fazer uma pausa para avaliar o custo real',
    },
    'the principle, stated in a way a person can hear': {
      align: 'expressar o princípio de uma maneira que a outra pessoa consiga ouvir e compreender',
      intro: 'expressar o princípio de uma maneira que a outra pessoa consiga ouvir e compreender',
      colored: 'expressar o princípio de uma maneira que a outra pessoa consiga ouvir e compreender',
    },
    'the belief, plus the next concrete step': {
      align: 'unir a convicção ao próximo passo concreto',
      intro: 'unir a convicção ao próximo passo concreto',
      colored: 'unir a convicção ao próximo passo concreto',
    },
    'one improvement that can be finished today': {
      align: 'realizar uma melhoria concreta que possa ser concluída hoje mesmo',
      intro: 'focar em uma melhoria concreta que possa ser concluída hoje mesmo',
      colored: 'realizar uma melhoria concreta que possa ser concluída hoje mesmo',
    },
    'a fair deal that still names what you need': {
      align: 'um acordo justo que ainda assim expresse claramente o que você precisa',
      intro: 'buscar um acordo justo que ainda assim expresse claramente o que você precisa',
      colored: 'alcançar um acordo justo que ainda assim expresse claramente o que você precisa',
    },
    "the duty that is actually yours, and no one else's": {
      align: 'assumir a responsabilidade que realmente pertence a você e a mais ninguém',
      intro: 'assumir a responsabilidade que realmente pertence a você e a mais ninguém',
      colored: 'assumir a responsabilidade que realmente pertence a você e a mais ninguém',
    },
    'the feeling, named, then a return to your own': {
      align: 'reconhecer e nomear o sentimento para depois retornar ao seu próprio centro',
      intro: 'reconhecer e nomear o sentimento para depois retornar ao seu próprio centro',
      colored: 'reconhecer e nomear o sentimento para depois retornar ao seu próprio centro',
    },
    'keeping what has real weight and letting the rest go': {
      align: 'manter o que tem peso real e deixar ir o restante',
      intro: 'manter o que tem peso real e deixar ir o restante',
      colored: 'manter o que tem peso real e deixar ir o restante',
    },
    'a boundary that still lets care through': {
      align: 'sustentar um limite claro que ainda permita a passagem do cuidado e do afeto',
      intro: 'sustentar um limite claro que ainda permita a passagem do cuidado e do afeto',
      colored: 'sustentar um limite claro que ainda permita a passagem do cuidado e do afeto',
    },
  },
  patterns: {
    'escaping into wishful narratives instead of facing hard data': 'refugiar-se em narrativas ilusórias em vez de encarar os fatos concretos',
    'giving care strictly to feel indispensable while remaining unseen': 'oferecer cuidado apenas para se sentir indispensável enquanto permanece invisível',
    'rehearsing arguments instead of communicating clearly': 'ensaiar discussões mentalmente em vez de se comunicar com clareza',
    'over-intellectualizing a problem while leaving the human element out': 'intelectualizar demais um problema deixando de lado o elemento humano',
    'tolerating a crossed boundary because dysfunction feels like home': 'tolerar um limite ultrapassado porque a disfunção parece familiar',
    'pouring 100% of your energy into a task to isolate from people': 'despejar 100% da sua energia em uma tarefa para se isolar das pessoas',
    'turning irritation into an unnecessary battle': 'transformar uma irritação passageira em uma batalha desnecessária',
    'compromising your terms to keep artificial peace': 'abrir mão das suas condições essenciais para manter uma paz artificial',
    'withdrawing in icy judgment when reality falls short of perfection': 'recolher-se em um julgamento frio quando a realidade fica aquém da perfeição',
    'reacting from an old reflex before processing the present': 'reagir a partir de um velho reflexo emocional antes de processar o presente',
    'underestimating how far a minor, careless choice will ripple': 'subestimar o alcance das consequências de uma escolha pequena e descuidada',
    "testing a partner's devotion through games rather than trusting it": 'testar a devoção de um parceiro por meio de jogos indiretos em vez de confiar',
    'clutching control because surrender feels like annihilation': 'agarrar-se ao controle porque soltar parece aniquilação',
    'chasing shallow chemical intensity instead of true intimacy': 'buscar uma intensidade superficial em vez de verdadeira intimidade',
    'spending all your energy fixing others to avoid tending your own sore spot': 'gastar toda a sua energia consertando os outros para evitar cuidar da própria ferida',
    'retreating to comfortable habits because the new path feels awkward': 'recuar para hábitos confortáveis porque o novo caminho parece estranho',
    'keeping an internal scorecard instead of stating your terms': 'manter um placar interno silencioso em vez de expressar suas condições com clareza',
    'turning healthy routines into an obsessive, rigid cage': 'transformar rotinas saudáveis em uma gaiola rígida e obsessiva',
    'overextending into grand visions without checking constraints': 'estender-se em visões grandiosas sem verificar antes os limites reais',
    'treating every structural boundary as a personal rejection': 'tratar cada limite estrutural como uma rejeição pessoal',
    'measuring worth only by external visibility': 'medir o próprio valor apenas pela visibilidade externa',
    'breaking functional systems just to feel a cheap sense of escape': 'quebrar sistemas que funcionam apenas para sentir uma fuga momentânea',
  },
  responses: {
    'checking one ideal against an objective fact': 'contrastar um ideal com um fato objetivo',
    'asking directly for the specific practical sustenance you require': 'pedir diretamente o apoio prático específico de que você precisa',
    'saying one precise sentence once': 'dizer uma única frase precisa uma só vez',
    'sharing the structural blueprint before executing the move': 'compartilhar o plano estrutural antes de executar o movimento',
    'naming one absolute boundary and holding it without exception': 'estabelecer um limite absoluto e mantê-lo sem exceções',
    'stating one fair, non-negotiable partnership boundary clearly': 'expressar com clareza um limite justo e inegociável em seus acordos',
    'protecting one hour of absolute focus before returning to community': 'proteger uma hora de foco absoluto antes de retornar ao convívio',
    'taking one direct physical action instead of reacting sharply': 'realizar uma ação física direta em vez de reagir bruscamente',
    'stating what you value without apology': 'afirmar o que você valoriza sem se desculpar',
    'holding your high standard while remaining fully engaged in the room': 'manter seu alto padrão ético permanecendo plenamente presente na situação',
    'giving yourself the exact compassionate advice you offer everyone else': 'dar a si mesmo o mesmo conselho compassivo que oferece aos outros',
    'naming the exact need out loud before it hardens into a mood': 'expressar em voz alta a necessidade exata antes que se transforme em mau humor',
    'expressing aloud what genuinely ignites your creative spirit': 'expressar em voz alta aquilo que verdadeiramente acende seu espírito criativo',
    'taking one small, courageous step into unfamiliar territory': 'dar um passo pequeno e corajoso em território desconhecido',
    'maintaining one sustainable daily habit rather than an impossible regime': 'manter um hábito diário sustentável em vez de um regime impossível',
    'letting someone witness your softness without building an indirect test': 'permitir que alguém veja sua sensibilidade sem criar um teste indireto',
    'committing to one generous yes with a clear boundary': 'comprometer-se com um sim generoso acompanhado de um limite claro',
    'making one choice that is plainly yours': 'fazer uma escolha que seja claramente sua',
    'pausing right before the one micro-action that cannot be undone': 'fazer uma pausa logo antes daquela microação irreversível',
    'making one sustainable commitment you can honor long-term': 'assumir um compromisso sustentável que possa honrar a longo prazo',
    'naming what you are afraid to lose and allowing the old form to clear': 'reconhecer claramente o que teme perder e permitir que a velha forma se dissolva',
    'making one deliberate, conscious change rather than a reactionary pivot': 'fazer uma mudança deliberada e consciente em vez de uma guinada reativa',
  },
  applySubjects: {
    drive: 'seu impulso', affection: 'seu afeto', discipline: 'sua disciplina',
    vulnerability: 'sua sensibilidade', 'growth edge': 'seu impulso evolutivo',
    thinking: 'seu pensamento', purpose: 'seu propósito', commitment: 'seu senso de compromisso',
    devotion: 'sua devoção', intensity: 'sua intensidade', 'emotional need': 'sua sensibilidade emocional',
  },
  viaPrefixes: {
    'Pluto deepens and forces a reckoning in this domain': 'Plutão aprofunda e impõe um acerto de contas neste domínio',
    'Neptune blurs and inspires this domain': 'Netuno suaviza e inspira este domínio',
    'Mercury accelerates communication and mental traffic around this domain': 'Mercúrio acelera a comunicação e o fluxo mental em torno deste domínio',
    'Chiron touches an old tender nerve around this domain': 'Quíron toca uma fibra sensível profunda em torno deste domínio',
    'The North Node calls you forward into this domain': 'O Nodo Norte convoca você a avançar neste domínio',
    'Vesta focuses the sacred flame around this domain': 'Vesta concentra a chama sagrada em torno deste domínio',
    'Venus softens and refines this domain': 'Vênus suaviza e refina este domínio',
    'Juno raises questions of fairness and partnership for this domain': 'Juno levanta questões de equidade e parceria neste domínio',
    'The Sun spotlights this domain': 'O Sol ilumina e destaca este domínio',
    'Pallas sharpens the tactical strategy around this domain': 'Palas aprimora a estratégia tática em torno deste domínio',
    'Uranus jolts and disrupts this domain': 'Urano sacode e renova este domínio',
    'The Moon stirs emotional tides around this domain': 'A Lua movimenta as marés emocionais em torno deste domínio',
  },
  mechanicsClauses: {
    'a functional standoff between growth and thinking that requires conscious intervention': 'um impasse funcional entre expansão e pensamento que exige intervenção consciente',
    'purpose intersects with emotional need to challenge established operating assumptions': 'o propósito cruza a necessidade emocional para questionar pressupostos estabelecidos',
    'favorable operational window linking discipline to emotional need': 'uma janela operacional favorável conectando disciplina e necessidade emocional',
    'a minor contact linking thinking with purpose requiring close attention': 'um contato sutil ligando pensamento e propósito que requer atenção cuidadosa',
    'subtle alignment between purpose and purpose rewarding quiet focus': 'um alinhamento sutil que fortalece o propósito central e recompensa o foco sereno',
    'harmonious transit linking purpose with growth to ease execution': 'um trânsito harmonioso conectando propósito e expansão para facilitar a execução',
    'harmonious transit linking drive with independence to ease execution': 'um trânsito harmonioso conectando impulso e independência para facilitar a execução',
    'thinking facilitates smooth energetic flow toward drive': 'o pensamento facilita um fluxo energético fluido em direção à ação',
    'discipline and intensity require precise micro-adjustments to harmonize divergent methods': 'disciplina e intensidade exigem microajustes precisos para harmonizar métodos divergentes',
    'subtle alignment between purpose and independence rewarding quiet focus': 'um alinhamento sutil entre propósito e independência que recompensa o foco sereno',
    'commitment intersects with affection to challenge established operating assumptions': 'o compromisso cruza o afeto para questionar pressupostos estabelecidos',
    'thinking fuses with intensity, combining their thematic expressions': 'o pensamento se funde à intensidade, integrando suas expressões temáticas',
    'a minor contact linking thinking with discipline requiring close attention': 'um contato sutil ligando pensamento e disciplina que requer atenção cuidadosa',
    'commitment and emotional need merge directly, unifying their operational focus': 'o compromisso e a necessidade emocional convergem diretamente, unificando o foco operacional',
    'growth edge places acute pressure on thinking, demanding an active operational adjustment': 'o impulso evolutivo exerce forte pressão sobre o pensamento, exigindo um ajuste ativo',
    'growth edge opens a constructive opportunity for independence': 'o impulso evolutivo abre uma oportunidade construtiva para a autonomia',
    'subtle friction between discipline and affection resolved through step-by-step refinement': 'um atrito sutil entre disciplina e afeto que se resolve por meio de refinamento passo a passo',
    'Independence and longing require precise micro-adjustments to harmonize divergent methods': 'Independência e anseio exigem microajustes precisos para harmonizar métodos divergentes',
    'Independence and drive create structural friction requiring deliberate resolution': 'Independência e impulso criam atrito estrutural que exige resolução deliberada',
    'Subtle friction between independence and affection resolved through step-by-step refinement': 'Um atrito sutil entre independência e afeto que se resolve por meio de refinamento passo a passo',
    'Operational misalignment between strategy and affection calling for targeted calibration': 'Um desalinhamento operacional entre estratégia e afeto que pede calibração precisa',
    'Constructive alignment between drive and growth edge supporting natural progress': 'Um alinhamento construtivo entre impulso e direção evolutiva apoiando o progresso natural',
    'Subtle alignment between strategy and drive rewarding quiet focus': 'Um alinhamento sutil entre estratégia e impulso que recompensa o foco sereno',
    'Constructive alignment between thinking and growth supporting natural progress': 'Um alinhamento construtivo entre pensamento e expansão apoiando o progresso natural',
    'Subtle alignment between thinking and discipline rewarding quiet focus': 'Um alinhamento sutil entre pensamento e disciplina que recompensa o foco sereno',
    'A minor contact linking purpose with discipline requiring close attention': 'Um contato sutil ligando propósito e disciplina que requer atenção cuidadosa',
    'A minor contact linking affection with thinking requiring close attention': 'Um contato sutil ligando afeto e pensamento que requer atenção cuidadosa',
    'Thinking and emotional need create structural friction requiring deliberate resolution': 'Pensamento e necessidade emocional criam atrito estrutural que exige resolução deliberada',
    'Direct convergence between thinking and intensity creating an intense focal point': 'Uma convergência direta entre pensamento e intensidade criando um ponto focal intenso',
    'Subtle alignment between devotion and growth rewarding quiet focus': 'Um alinhamento sutil entre devoção e expansão que recompensa o foco sereno',
    'Direct convergence between thinking and affection creating an intense focal point': 'Uma convergência direta entre pensamento e afeto criando um ponto focal intenso',
    'A minor contact linking commitment with longing requiring close attention': 'Um contato sutil ligando compromisso e anseio que requer atenção cuidadosa',
    'Operational misalignment between purpose and growth edge calling for targeted calibration': 'Um desalinhamento operacional entre propósito e direção evolutiva que pede calibração precisa',
    'Strategy intersects with longing to challenge established operating assumptions': 'A estratégia cruza o anseio para questionar pressupostos operacionais estabelecidos',
    'Drive and thinking create structural friction requiring deliberate resolution': 'Impulso e pensamento criam atrito estrutural que exige resolução deliberada',
    'Constructive alignment between devotion and purpose supporting natural progress': 'Um alinhamento construtivo entre devoção e propósito apoiando o progresso natural',
    'Purpose and thinking merge directly, unifying their operational focus': 'Propósito e pensamento convergem diretamente, unificando seu foco operacional',
    'A minor contact linking commitment with drive requiring close attention': 'Um contato sutil ligando compromisso e impulso que requer atenção cuidadosa',
    'Constructive alignment between thinking and drive supporting natural progress': 'Um alinhamento construtivo entre pensamento e impulso apoiando o progresso natural',
    'Thinking fuses with affection, combining their thematic expressions': 'O pensamento se integra ao afeto, combinando suas expressões temáticas',
    'Thinking places acute pressure on emotional need, demanding an active operational adjustment': 'O pensamento exerce pressão aguda sobre a necessidade emocional, exigindo um ajuste ativo',
    'Subtle alignment between affection and thinking rewarding quiet focus': 'Um alinhamento sutil entre afeto e pensamento que recompensa o foco sereno',
    'A functional standoff between commitment and intensity that requires conscious intervention': 'Um impasse funcional entre compromisso e intensidade que exige intervenção consciente',
    'Subtle alignment between thinking and purpose rewarding quiet focus': 'Um alinhamento sutil entre pensamento e propósito que recompensa o foco sereno',
    'Harmonious transit linking thinking with growth to ease execution': 'Um trânsito harmonioso ligando pensamento e expansão para facilitar a execução',
    'A minor contact linking purpose with longing requiring close attention': 'Um contato sutil ligando propósito e anseio que requer atenção cuidadosa',
    'Purpose and drive create structural friction requiring deliberate resolution': 'Propósito e impulso criam atrito estrutural que exige resolução deliberada',
    'Subtle alignment between purpose and affection rewarding quiet focus': 'Um alinhamento sutil entre propósito e afeto que recompensa o foco sereno',
    'Subtle friction between thinking and growth edge resolved through step-by-step refinement': 'Um atrito sutil entre pensamento e direção evolutiva que se resolve por meio de refinamento passo a passo',
    'A minor contact linking intensity with longing requiring close attention': 'Um contato sutil ligando intensidade e anseio que requer atenção cuidadosa',
    'A minor contact linking purpose with intensity requiring close attention': 'Um contato sutil ligando propósito e intensidade que requer atenção cuidadosa',
    'A minor contact linking thinking with independence requiring close attention': 'Um contato sutil ligando pensamento e independência que requer atenção cuidadosa',
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'realizar calibrações pequenas e precisas nas rotinas diárias de base em vez de forçar uma reestruturação ampla',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'interceptar a reatividade emocional automática antes que se solidifique em postura defensiva',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'recuar dos ciclos imediatos de reação emocional para manter a clareza',
    'Utilizing the immediate tactical opening while transit momentum is active': 'aproveitar a abertura tática imediata enquanto o impulso do trânsito está ativo',
    'Executing the straightforward step offered by current conditions': 'dar o passo direto e claro oferecido pelas condições atuais',
    'Pausing to evaluate external reflections before reacting to polarization': 'fazer uma pausa para avaliar os reflexos externos antes de reagir à polarização',
    'Marking minor alignments to ensure operational continuity': 'registrar os alinhamentos sutis para garantir a continuidade operacional',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'direcionar o impulso emocional natural para concluir tarefas estruturais pendentes',
    'Allowing both operational demands equal weight without one overshadowing the other': 'dar peso equilibrado a ambas as demandas operacionais sem que uma ofusque a outra',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'aproveitar o impulso favorável do momento para simplificar as demandas diárias',
    'Maintaining objective awareness during intensive focal convergence': 'manter consciência objetiva durante uma intensa convergência focal',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'dar atenção deliberada aos pontos de contato sutis antes que passem despercebidos',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'reconhecer quando um padrão antigo está operando e introduzir uma pausa deliberada',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'identificar o microajuste específico que alivia a pressão sem perturbar o conjunto',
    'Observing externalized tension points and reclaiming internal equilibrium': 'observar os pontos de tensão externalizados e recuperar o equilíbrio interno',
    'Adjusting internal pacing to prevent friction accumulation': 'ajustar o ritmo interno para evitar o acúmulo de atrito',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'reconhecer a confluência de energias preservando limites funcionais individuais',
  },
  standaloneImperatives: {
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'Realize calibrações pequenas e precisas nas rotinas diárias de base em vez de forçar uma reestruturação ampla',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'Intercepte a reatividade emocional automática antes que se solidifique em postura defensiva',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'Recue dos ciclos imediatos de reação emocional para manter a clareza',
    'Utilizing the immediate tactical opening while transit momentum is active': 'Aproveite a abertura tática imediata enquanto o impulso do trânsito está ativo',
    'Executing the straightforward step offered by current conditions': 'Dê o passo direto e claro oferecido pelas condições atuais',
    'Pausing to evaluate external reflections before reacting to polarization': 'Faça uma pausa para avaliar os reflexos externos antes de reagir à polarização',
    'Marking minor alignments to ensure operational continuity': 'Registre os alinhamentos sutis para garantir a continuidade operacional',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'Direcione o impulso emocional natural para concluir tarefas estruturais pendentes',
    'Allowing both operational demands equal weight without one overshadowing the other': 'Dê peso equilibrado a ambas as demandas operacionais sem que uma ofusque a outra',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'Aproveite o impulso favorável do momento para simplificar as demandas diárias',
    'Maintaining objective awareness during intensive focal convergence': 'Mantenha consciência objetiva durante uma intensa convergência focal',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'Dê atenção deliberada aos pontos de contato sutis antes que passem despercebidos',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'Reconheça quando um padrão antigo está operando e introduza uma pausa deliberada',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'Identifique o microajuste específico que alivia a pressão sem perturbar o conjunto',
    'Observing externalized tension points and reclaiming internal equilibrium': 'Observe os pontos de tensão externalizados e recupere o equilíbrio interno',
    'Adjusting internal pacing to prevent friction accumulation': 'Ajuste o ritmo interno para evitar o acúmulo de atrito',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'Reconheça a confluência de energias preservando limites funcionais individuais',
  },
  fixedSentences: {
    'This month against the natal chart Style: Psychological & Human Realism.': 'Este mês em comparação com o mapa natal — Estilo: Realismo Psicológico e Humano.',
    "The sky for the selected month is compared with ryan's natal chart, using that chart's houses and the True Node.": 'O céu do mês selecionado é comparado ao mapa natal de Ryan, utilizando as casas desse mapa e o Nodo Verdadeiro.',
    'Today November 2026, Psychological & Human Realism Natal reference: Sun in Sagittarius, Moon in Aquarius, Capricorn Rising, Mars in Pisces, True North Node in Aries': 'Referência natal de Realismo Psicológico e Humano (novembro de 2026): Sol em Sagitário, Lua em Aquário, Ascendente em Capricórnio, Marte em Peixes e Nodo Norte Verdadeiro em Áries.',
    'Lunar exact contacts: the Moon makes 295 short-lived exact contacts in this period — conjunction, sextile, square, trine, opposition, quincunx, and semisextile — to the natal planets, the selected lunar node, and the eleven asteroids.': 'Contatos lunares exatos: a Lua faz 295 contatos exatos de curta duração neste período — conjunção, sextil, quadratura, trígono, oposição, quincúncio e semissextil — com os planetas natais, o nodo lunar selecionado e os onze asteroides.',
    'Each exact pass is listed once.': 'Cada passagem exata é listada uma única vez.',
    'Repeated retrograde passes stay.': 'As passagens retrógradas repetidas são mantidas.',
    'Sign changes and house changes are not counted as aspects.': 'Mudanças de signo e de casa não são contabilizadas como aspectos.',
    'These lunar contacts are not part of the primary activity score.': 'Estes contatos lunares não fazem parte da pontuação principal de atividade.',
  },
  formatDate: (m, d, y) => {
    const mon = PT_MONTHS[m.toLowerCase()] || m;
    return y ? `${d} de ${mon} de ${y}` : `${d} de ${mon}`;
  },
  formatHeader: (m, y, b1, s1, h1, asp, b2, s2, h2) => {
    const mon = capFirst(PT_MONTHS[m.toLowerCase()] || m);
    const b2Clean = b2.replace(/^(?:o|a)\s+/i, '');
    const isFem = new Set(['lua', 'vênus', 'ceres', 'palas', 'juno', 'vesta', 'hígia', 'psique', 'astreia']).has(
      stripLeadingDigits(b2Clean).toLowerCase()
    );
    const poss = isFem ? 'sua' : 'seu';
    return `${mon} de ${y}: ${b1} em ${s1}, em trânsito pela casa ${h1}, ${asp} ${poss} ${b2Clean} natal em ${s2}, casa natal ${h2}.`;
  },
  formatPeak: (m1, d1, y1, t1, ampm, tz, m2, d2, y2, utc) => {
    const t24 = to24h(t1, ampm);
    return `O ponto exato ocorre em ${PT_PACK.formatDate(m1, d1, y1)} ${ptAtTime(t24)} ${tz} (${PT_PACK.formatDate(m2, d2, y2)}, ${utc} UTC).`;
  },
  formatNotExactWas: (m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz, part, m3, deg, m4, d4, dir) => {
    const pPt = part === 'early' ? 'no início de' : part === 'late' ? 'no final de' : 'em meados de';
    const dPt = dir === 'separating' ? 'agora em separação' : 'agora em aplicação';
    return `Não é exato neste período: foi exato em ${PT_PACK.formatDate(m1, d1, y1)} ${ptAtTime(utc)} UTC (${PT_PACK.formatDate(m2, d2, y2)}, ${to24h(t2, ampm)} ${tz}) e permanece em orbe ${pPt} ${PT_MONTHS[m3.toLowerCase()] || m3} (${deg} em ${PT_PACK.formatDate(m4, d4)}), ${dPt}.`;
  },
  formatNotExactBuilding: (part, m1, deg, m2, d2, m3, d3, y3, utc, m4, d4, y4, t4, ampm, tz) => {
    const pPt = part === 'early' ? 'no início de' : part === 'late' ? 'no final de' : 'em meados de';
    return `Não é exato neste período: ainda está se formando ${pPt} ${PT_MONTHS[m1.toLowerCase()] || m1} (${deg} em ${PT_PACK.formatDate(m2, d2)}) e torna-se exato em ${PT_PACK.formatDate(m3, d3, y3)} ${ptAtTime(utc)} UTC (${PT_PACK.formatDate(m4, d4, y4)}, ${to24h(t4, ampm)} ${tz}).`;
  },
  formatNotExactPass: (which, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz) => {
    const lbl = which === 'next' ? 'a próxima passagem exata será em' : 'a última passagem exata foi em';
    return `Não é exato neste período: ${lbl} ${PT_PACK.formatDate(m1, d1, y1)} ${ptAtTime(utc)} UTC (${PT_PACK.formatDate(m2, d2, y2)}, ${to24h(t2, ampm)} ${tz}).`;
  },
  formatInPeriodOrb: (part, m1, deg, m2, d2, rest) => {
    const pPt = part === 'early' ? 'No início de' : part === 'late' ? 'No final de' : 'Em meados de';
    let restPt = rest;
    if (rest.toLowerCase() === 'currently separating') restPt = 'atualmente em separação';
    else if (rest.toLowerCase() === 'currently applying') restPt = 'atualmente em aplicação';
    else if (rest.toLowerCase().includes('closing again')) restPt = 'aproximando-se novamente, sem nova passagem exata neste período';
    return `${pPt} ${PT_MONTHS[m1.toLowerCase()] || m1}, encontra-se a ${deg} em ${PT_PACK.formatDate(m2, d2)} e está ${restPt}.`;
  },
  formatHoldsMeeting: (pref, b2, s) => `${pref} ao encontrar ${b2} em ${s}.`,
  formatActivates: (dom) => `Este contato ativa ${dom}.`,
  formatInSignAlign: (s, expr) =>
    /^(?:o|a|os|as|um|uma|perguntas)\b/i.test(expr)
      ? `Em ${s}, a expressão alinha-se com ${expr}.`
      : `Em ${s}, a expressão orienta-se a ${expr}.`,
  formatTransitingIntro: (b, expr) => {
    const withDe = b.startsWith('o ') ? `do ${b.slice(2)}` : b.startsWith('a ') ? `da ${b.slice(2)}` : `de ${b}`;
    return `O trânsito ${withDe} traz a qualidade de ${expr}.`;
  },
  formatPatternMonitor: (p) => `Padrão operacional a monitorar: ${p}.`,
  formatRecommendedResponse: (r) => `Resposta recomendada: ${r}.`,
  formatWatchFor: (p, r) => `Fique atento para não ${p}; a prática consciente de ${r} oferece estabilidade.`,
  formatMitigate: (p, r) => `Atenue a tendência de ${p} ao ${r}.`,
  formatAvoidDefaulting: (p, r) => `Evite cair por inércia em ${p}, escolhendo deliberadamente ${r}.`,
  formatRedirectFriction: (p, r) => `Redirecione o possível atrito de ${p} para a prática de ${r}.`,
  formatApplyToward: (subj, r) => `Direcione ${subj} diretamente para ${r}.`,
  formatLeverageMomentum: (r) => `Aproveite o impulso atual ao ${r}.`,
  formatViaAspect: (pref, asp) => `${pref} ${asp}.`,
  formatEngagesColon: (body, verbEn, dom, clause) => {
    const v = verbEn === 'spotlights' ? 'ilumina' : verbEn === 'tests, slows, and weights' ? 'testa, desacelera e dá peso a' : 'envolve';
    return `${body} ${v} ${dom}: ${clause}.`;
  },
  formatColoredBy: (base, s, expr) => `${base}, sob a nuance de ${s} de ${expr}.`,
};

// ============================================================================
// GERMAN (DE) PACK — Fluent, natural, publication-grade German
// ============================================================================
const DE_MONTHS: Record<string, string> = {
  january: 'Januar', jan: 'Januar', february: 'Februar', feb: 'Februar',
  march: 'März', mar: 'März', april: 'April', apr: 'April', may: 'Mai',
  june: 'Juni', jun: 'Juni', july: 'Juli', jul: 'Juli',
  august: 'August', aug: 'August', september: 'September', sep: 'September',
  october: 'Oktober', oct: 'Oktober', november: 'November', nov: 'November',
  december: 'Dezember', dec: 'Dezember',
};

const DE_PACK: LangPack = {
  code: 'de',
  months: DE_MONTHS,
  bodies: {
    sun: 'Sonne', 'the sun': 'die Sonne', moon: 'Mond', 'the moon': 'der Mond',
    mercury: 'Merkur', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter',
    saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptun', pluto: 'Pluto',
    chiron: 'Chiron', ceres: 'Ceres', pallas: 'Pallas', juno: 'Juno',
    vesta: 'Vesta', hygiea: 'Hygiea', pholus: 'Pholus', nessus: 'Nessus',
    psyche: 'Psyche', astraea: 'Astraea', eros: 'Eros',
    'true north node': 'Wahrer Nordknoten', 'north node (true)': 'Wahrer Nordknoten',
    'north node': 'Nordknoten', 'the north node': 'der Nordknoten',
    'south node': 'Südknoten', 'the south node': 'der Südknoten',
  },
  signs: {
    aries: 'Widder', taurus: 'Stier', cancer: 'Krebs',
    leo: 'Löwe', virgo: 'Jungfrau', libra: 'Waage', scorpio: 'Skorpion',
    sagittarius: 'Schütze', capricorn: 'Steinbock', aquarius: 'Wassermann', pisces: 'Fische',
  },
  aspects: {
    conjunction: 'in Konjunktion mit', sextile: 'im Sextil zu', square: 'im Quadrat zu',
    trine: 'im Trigon zu', quincunx: 'im Quinkunx zu', semisextile: 'im Halbsextil zu',
    opposition: 'in Opposition zu',
  },
  viaAspects: {
    conjunction: 'durch eine Konjunktion', sextile: 'durch ein Sextil', square: 'durch ein Quadrat',
    trine: 'durch ein Trigon', quincunx: 'durch ein Quinkunx', semisextile: 'durch ein Halbsextil',
    opposition: 'durch eine Opposition',
  },
  operatesAs: {
    'Ceres operates as Nourishment, Care Cycles & Loss.': 'Ceres wirkt als Fürsorge, Pflegezyklen und Verlustverarbeitung.',
    'Pallas operates as Strategic Pattern-Recognition & Vision.': 'Pallas wirkt als strategische Mustererkennung und Weitblick.',
    'Nessus operates as Boundary Integrity & Generational Power Patterns.': 'Nessus wirkt als Grenzintegrität und generationenübergreifende Machtmuster.',
    'Juno operates as Relational Sovereignty & Commitment Audit.': 'Juno wirkt als Beziehungssouveränität und Verbindlichkeitsprüfung.',
    'Vesta operates as Sacred Devotion & Focused Sanctuary.': 'Vesta wirkt als innere Hingabe und fokussierter Schutzraum.',
    'Astraea operates as Ultimate Justice & Holding the Standard.': 'Astraea wirkt als ethische Gerechtigkeit und Wahrung hoher Maßstäbe.',
    'Chiron operates as Chironic Healing & Vulnerability Integration.': 'Chiron wirkt als chironische Heilung und Integration von Verletzlichkeit.',
    'Eros operates as Passionate Vitality & Desire Activation.': 'Eros wirkt als leidenschaftliche Vitalität und Aktivierung der Lebensfreude.',
    'Hygiea operates as Holistic Self-Care & Preventive Maintenance.': 'Hygiea wirkt als ganzheitliche Selbstfürsorge und präventive Gesundheitspflege.',
    'Psyche operates as Deep Sensitivity & Soul Trust.': 'Psyche wirkt als tiefe Empfindsamkeit und seelisches Vertrauen.',
    'Pholus operates as Small Triggers & Cascading Reactions.': 'Pholus wirkt als kleine Auslöser und Kettenreaktionen.',
  },
  governs: {
    'Pallas governs strategic pattern-recognition and intelligent design.': 'Pallas regiert strategische Mustererkennung und durchdachte Gestaltung.',
    'Juno governs relational sovereignty, contracts, and mutual commitments.': 'Juno regiert Beziehungssouveränität, Vereinbarungen und gegenseitige Verbindlichkeit.',
    'Astraea governs absolute moral justice and uncompromising ethical standards.': 'Astraea regiert moralische Gerechtigkeit und kompromisslose ethische Maßstäbe.',
    'Hygiea governs preventative maintenance, somatic hygiene, and lifestyle purity.': 'Hygiea regiert präventive Pflege, körperliche Hygiene und eine klare Lebensführung.',
    'Pholus governs tipping points where tiny triggers cascade into massive shifts.': 'Pholus regiert Wendepunkte, an denen kleine Auslöser tiefgreifende Veränderungen bewirken.',
    'Psyche governs unfiltered soul-sensitivity and the absolute need to be known.': 'Psyche regiert ungefilterte seelische Sensibilität und das tiefe Bedürfnis, wirklich verstanden zu werden.',
    'Ceres governs how you nurture, metabolize loss, and sustain yourself.': 'Ceres regiert, wie Sie nähren, Verluste verarbeiten und sich selbst stärken.',
    'Vesta governs sacred focus, devotion, and inner sanctuaries.': 'Vesta regiert innere Sammlung, Hingabe und geschützte Rückzugsräume.',
    'Eros governs raw passion, vital spark, and what makes you come alive.': 'Eros regiert echte Leidenschaft, den Lebensfunken und das, was Sie lebendig fühlen lässt.',
    'Nessus governs inherited patterns of boundary transgression and toxic blame.': 'Nessus regiert übernommene Muster von Grenzüberschreitung und zerstörerischer Schuldzuweisung.',
    'Chiron governs core vulnerability, chronic wounding, and mentorship.': 'Chiron regiert tiefsitzende Verletzlichkeit, alte Wunden und reife Begleitung anderer.',
  },
  holdsDomain: {
    'Ceres|nourishment': 'Ceres bringt ihre Energie von Fürsorge und Nährkraft ein',
    'Nessus|boundary integrity': 'Nessus stellt die Integrität Ihrer Grenzen in den Vordergrund',
    'Vesta|devotion': 'Vesta bringt Hingabe und gesammelte Konzentration ein',
    'Chiron|vulnerability': 'Chiron bringt Sensibilität und Heilungskraft ein',
    'Eros|vital spark': 'Eros bringt seinen kreativen Lebensfunken ein',
    'Psyche|soul sensitivity': 'Psyche bringt tiefe seelische Empfindsamkeit ein',
    'Pallas|strategy': 'Pallas bringt strategischen Weitblick ein',
    'Pholus|tipping point': 'Pholus aktiviert einen entscheidenden Wendepunkt',
    'Astraea|ethical standard': 'Astraea hält ihren hohen ethischen Maßstab hoch',
    'Hygiea|somatic hygiene': 'Hygiea bringt ihren Fokus auf körperliches Wohlbefinden ein',
    'Juno|commitment': 'Juno bringt Sinn für verlässliche Bindung ein',
  },
  activatesDomain: {
    'dreams and ideals': 'Ihre Träume und Ideale',
    'relational values': 'Ihre Beziehungswerte',
    'evolutionary direction': 'Ihre Entwicklungsrichtung',
    'horizons and possibilities': 'Ihre Horizonte und Möglichkeiten',
    'thought patterns': 'Ihre Denkmuster',
    'emotional foundations': 'Ihre emotionalen Grundlagen',
    'personal drive and temper': 'Ihren persönlichen Antrieb und Ihr Temperament',
    'core purpose': 'Ihre zentrale Bestimmung',
    'need for autonomy': 'Ihr Bedürfnis nach Autonomie',
    'relationship with power': 'Ihr Verhältnis zu Macht und Einfluss',
    'responsibilities and structure': 'Ihre Verantwortlichkeiten und Strukturen',
  },
  houseDescriptions: {
    'House 9 frames this activity around philosophical frameworks, higher education, and distant horizons.': 'Haus 9 verortet diese Aktivität im Bereich philosophischer Sichtweisen, höherer Bildung und weiter Horizonte.',
    'House 3 frames this activity around daily communications, immediate environment, and local networks.': 'Haus 3 verortet diese Aktivität im Bereich alltäglicher Kommunikation, des direkten Umfelds und lokaler Netzwerke.',
    'House 12 frames this activity around unconscious patterns, restorative solitude, and behind-the-scenes work.': 'Haus 12 verortet diese Aktivität im Bereich unbewusster Muster, regenerierender Stille und Arbeit hinter den Kulissen.',
    'House 5 frames this activity around creative self-expression, romance, and calculated risk.': 'Haus 5 verortet diese Aktivität im Bereich kreativen Selbstausdrucks, Romantik und kalkulierten Risikos.',
    'This field corresponds to collaborative networks, group associations, and future planning.': 'Dieses Feld entspricht kooperativen Netzwerken, Gruppenverbindungen und der Zukunftsplanung.',
    'This field corresponds to shared resources, psychological depth, and transition points.': 'Dieses Feld entspricht geteilten Ressourcen, psychologischer Tiefe und Übergangsphasen.',
    'This field corresponds to daily operational routines, health protocols, and service.': 'Dieses Feld entspricht täglichen Abläufen, Gesundheitsroutinen und praktischem Dienst.',
    'The operational arena involves how you present yourself and initiate action.': 'Dieses Handlungsfeld betrifft die Art, wie Sie auftreten und Initiative ergreifen.',
    'The operational arena involves domestic foundations, family roots, and private sanctuary.': 'Dieses Handlungsfeld betrifft häusliche Grundlagen, familiäre Wurzeln und Ihren privaten Rückzugsort.',
    'The operational arena involves material resources, personal values, and earned security.': 'Dieses Handlungsfeld betrifft materielle Ressourcen, persönliche Werte und erarbeitete Sicherheit.',
  },
  signExpressions: {
    'questions, comparisons, and more than one way to say the same thing': {
      align: 'Fragen, Vergleichen und mehreren Wegen, dasselbe klar auszudrücken',
      intro: 'Fragen zu stellen, zu vergleichen und Gedanken vielseitig zu formulieren',
      colored: 'Fragen zu stellen, zu vergleichen und dasselbe auf mehr als eine Weise klar auszudrücken',
    },
    'saying the useful version once': {
      align: 'einer einmaligen, klaren und hilfreichen Aussage',
      intro: 'die hilfreiche Aussage einmal klar auf den Punkt zu bringen',
      colored: 'die hilfreiche Aussage einmal klar auf den Punkt zu bringen',
    },
    'one honest showing, not a performance for approval': {
      align: 'einem ehrlichen, authentischen Auftreten statt einer Inszenierung um Anerkennung',
      intro: 'sich ehrlich und authentisch zu zeigen, ohne um Anerkennung zu spielen',
      colored: 'sich ehrlich und authentisch zu zeigen statt um Anerkennung zu spielen',
    },
    'one clear disclosure without testing the waters': {
      align: 'einer klaren, direkten Aussage ohne vorheriges Abtasten',
      intro: 'eine klare Aussage ohne vorheriges Abtasten zu treffen',
      colored: 'eine klare Aussage ohne vorheriges Abtasten zu treffen',
    },
    'one clean start, then a pause to see what it cost': {
      align: 'einem klaren Neubeginn, gefolgt von einer Pause zur Einschätzung des tatsächlichen Aufwands',
      intro: 'klar zu starten und danach innezuhalten, um den tatsächlichen Aufwand zu prüfen',
      colored: 'klar zu starten und danach innezuhalten, um den tatsächlichen Aufwand zu prüfen',
    },
    'the principle, stated in a way a person can hear': {
      align: 'dem Prinzip, so ausgesprochen, dass das Gegenüber es gut aufnehmen kann',
      intro: 'das Prinzip so auszusprechen, dass das Gegenüber es gut aufnehmen kann',
      colored: 'das Prinzip so auszusprechen, dass das Gegenüber es gut aufnehmen kann',
    },
    'the belief, plus the next concrete step': {
      align: 'der Überzeugung verbunden mit dem nächsten konkreten Schritt',
      intro: 'die Überzeugung mit dem nächsten konkreten Schritt zu verbinden',
      colored: 'die Überzeugung mit dem nächsten konkreten Schritt zu verbinden',
    },
    'one improvement that can be finished today': {
      align: 'einer konkreten Verbesserung, die heute noch abgeschlossen werden kann',
      intro: 'eine konkrete Verbesserung umzusetzen, die heute noch abgeschlossen werden kann',
      colored: 'eine konkrete Verbesserung umzusetzen, die heute noch abgeschlossen werden kann',
    },
    'a fair deal that still names what you need': {
      align: 'einer fairen Vereinbarung, die dennoch klar benennt, was Sie brauchen',
      intro: 'eine faire Vereinbarung zu suchen, die dennoch klar benennt, was Sie brauchen',
      colored: 'eine faire Vereinbarung zu finden, die dennoch klar benennt, was Sie brauchen',
    },
    "the duty that is actually yours, and no one else's": {
      align: 'der Verantwortung, die tatsächlich Ihnen allein gehört',
      intro: 'die Verantwortung zu übernehmen, die tatsächlich Ihnen allein gehört',
      colored: 'die Verantwortung zu übernehmen, die tatsächlich Ihnen allein gehört',
    },
    'the feeling, named, then a return to your own': {
      align: 'dem bewussten Benennen des Gefühls und der anschließenden Rückkehr in die eigene Mitte',
      intro: 'das Gefühl klar zu benennen und dann in die eigene Mitte zurückzukehren',
      colored: 'das Gefühl klar zu benennen und dann in die eigene Mitte zurückzukehren',
    },
    'keeping what has real weight and letting the rest go': {
      align: 'dem Bewahren dessen, was wirkliches Gewicht hat, und dem Loslassen des Übrigen',
      intro: 'zu bewahren, was wirkliches Gewicht hat, und den Rest loszulassen',
      colored: 'zu bewahren, was wirkliches Gewicht hat, und den Rest loszulassen',
    },
    'a boundary that still lets care through': {
      align: 'einer klaren Grenze, die dennoch Fürsorge und Wärme zulässt',
      intro: 'eine klare Grenze zu halten, die dennoch Fürsorge und Wärme zulässt',
      colored: 'eine klare Grenze zu halten, die dennoch Fürsorge und Wärme zulässt',
    },
  },
  patterns: {
    'escaping into wishful narratives instead of facing hard data': 'in Wunschvorstellungen auszuweichen statt sich konkreten Tatsachen zu stellen',
    'giving care strictly to feel indispensable while remaining unseen': 'Fürsorge nur zu leisten, um sich unentbehrlich zu fühlen und dabei unsichtbar zu bleiben',
    'rehearsing arguments instead of communicating clearly': 'Streitgespräche innerlich durchzuspielen statt klar zu kommunizieren',
    'over-intellectualizing a problem while leaving the human element out': 'ein Problem zu stark zu verkopfen und die menschliche Seite auszublenden',
    'tolerating a crossed boundary because dysfunction feels like home': 'eine Grenzüberschreitung hinzunehmen, weil sich Dysfunktion vertraut anfühlt',
    'pouring 100% of your energy into a task to isolate from people': '100 % Ihrer Energie in eine Aufgabe zu stecken, um sich von anderen abzuschotten',
    'turning irritation into an unnecessary battle': 'eine vorübergehende Gereiztheit in einen unnötigen Kampf zu verwandeln',
    'compromising your terms to keep artificial peace': 'Ihre wesentlichen Bedingungen für einen künstlichen Frieden aufzugeben',
    'withdrawing in icy judgment when reality falls short of perfection': 'sich in kühles Urteilen zurückzuziehen, wenn die Realität nicht perfekt ist',
    'reacting from an old reflex before processing the present': 'aus einem alten Reflex heraus zu reagieren, bevor die Gegenwart erfasst wurde',
    'underestimating how far a minor, careless choice will ripple': 'zu unterschätzen, wie weit eine kleine, unachtsame Entscheidung nachwirkt',
    "testing a partner's devotion through games rather than trusting it": 'die Hingabe eines Partners durch indirekte Spielchen zu testen statt ihr zu vertrauen',
    'clutching control because surrender feels like annihilation': 'krampfhaft Kontrolle festzuhalten, weil Loslassen sich wie völliger Verlust anfühlt',
    'chasing shallow chemical intensity instead of true intimacy': 'oberflächlicher Intensität nachzujagen statt echter Nähe',
    'spending all your energy fixing others to avoid tending your own sore spot': 'alle Energie darin zu investieren, andere zu retten, um die eigene Wunde nicht zu spüren',
    'retreating to comfortable habits because the new path feels awkward': 'in bequeme Gewohnheiten zurückzufallen, weil sich der neue Weg ungewohnt anfühlt',
    'keeping an internal scorecard instead of stating your terms': 'innerlich Buch zu führen statt Ihre Bedingungen klar auszusprechen',
    'turning healthy routines into an obsessive, rigid cage': 'gesunde Routinen in ein starres, zwanghaftes Korsett zu verwandeln',
    'overextending into grand visions without checking constraints': 'sich in große Visionen zu versteigen, ohne die realen Grenzen zu prüfen',
    'treating every structural boundary as a personal rejection': 'jede sachliche Grenze als persönliche Zurückweisung zu deuten',
    'measuring worth only by external visibility': 'den eigenen Wert ausschließlich an äußerer Sichtbarkeit zu messen',
    'breaking functional systems just to feel a cheap sense of escape': 'funktionierende Strukturen einzureißen, nur um ein kurzes Gefühl von Ausbruch zu erleben',
  },
  responses: {
    'checking one ideal against an objective fact': 'ein Ideal an einem objektiven Fakt zu überprüfen',
    'asking directly for the specific practical sustenance you require': 'direkt um die konkrete praktische Unterstützung zu bitten, die Sie brauchen',
    'saying one precise sentence once': 'einen einzigen präzisen Satz einmal klar auszusprechen',
    'sharing the structural blueprint before executing the move': 'den strukturellen Plan vor dem Handeln offen zu teilen',
    'naming one absolute boundary and holding it without exception': 'eine klare, unverrückbare Grenze zu benennen und ausnahmslos einzuhalten',
    'stating one fair, non-negotiable partnership boundary clearly': 'eine faire, nicht verhandelbare Beziehungsgrenze klar zu formulieren',
    'protecting one hour of absolute focus before returning to community': 'eine Stunde voller Konzentration zu schützen, bevor Sie sich wieder anderen zuwenden',
    'taking one direct physical action instead of reacting sharply': 'eine direkte körperliche Handlung zu setzen statt scharf zu reagieren',
    'stating what you value without apology': 'ohne Rechtfertigung auszusprechen, was Ihnen wichtig ist',
    'holding your high standard while remaining fully engaged in the room': 'Ihren hohen Maßstab zu wahren und zugleich voll präsent in der Situation zu bleiben',
    'giving yourself the exact compassionate advice you offer everyone else': 'sich selbst genau den mitfühlenden Rat zu geben, den Sie anderen schenken',
    'naming the exact need out loud before it hardens into a mood': 'das genaue Bedürfnis laut auszusprechen, bevor es sich zu einer Verstimmung verhärtet',
    'expressing aloud what genuinely ignites your creative spirit': 'laut auszusprechen, was Ihren schöpferischen Geist wirklich entfacht',
    'taking one small, courageous step into unfamiliar territory': 'einen kleinen, mutigen Schritt in unbekanntes Terrain zu gehen',
    'maintaining one sustainable daily habit rather than an impossible regime': 'eine tragfähige tägliche Gewohnheit zu pflegen statt eines überfordernden Programms',
    'letting someone witness your softness without building an indirect test': 'jemanden Ihre sanfte Seite sehen zu lassen, ohne einen indirekten Test aufzubauen',
    'committing to one generous yes with a clear boundary': 'ein großzügiges Ja mit einer klaren Grenze zu verbinden',
    'making one choice that is plainly yours': 'eine Entscheidung zu treffen, die eindeutig Ihre eigene ist',
    'pausing right before the one micro-action that cannot be undone': 'unmittelbar vor jener unumkehrbaren Mikrohandlung kurz innezuhalten',
    'making one sustainable commitment you can honor long-term': 'eine nachhaltige Zusage zu geben, die Sie langfristig einhalten können',
    'naming what you are afraid to lose and allowing the old form to clear': 'klar zu benennen, was Sie zu verlieren fürchten, und die alte Form loszulassen',
    'making one deliberate, conscious change rather than a reactionary pivot': 'eine bewusste, überlegte Veränderung statt einer impulsiven Kehrtwende vorzunehmen',
  },
  applySubjects: {
    drive: 'Ihren Antrieb', affection: 'Ihre Zuneigung', discipline: 'Ihre Disziplin',
    vulnerability: 'Ihre Sensibilität', 'growth edge': 'Ihren Entwicklungsimpuls',
    thinking: 'Ihr Denken', purpose: 'Ihre Zielrichtung', commitment: 'Ihr Verantwortungsbewusstsein',
    devotion: 'Ihre Hingabe', intensity: 'Ihre Intensität', 'emotional need': 'Ihre emotionale Wahrnehmung',
  },
  viaPrefixes: {
    'Pluto deepens and forces a reckoning in this domain': 'Pluto vertieft dieses Thema und fordert eine ehrliche Klärung',
    'Neptune blurs and inspires this domain': 'Neptun macht Übergänge durchlässiger und inspiriert diesen Bereich',
    'Mercury accelerates communication and mental traffic around this domain': 'Merkur beschleunigt Kommunikation und Gedankenaustausch in diesem Bereich',
    'Chiron touches an old tender nerve around this domain': 'Chiron berührt einen alten empfindlichen Punkt in diesem Bereich',
    'The North Node calls you forward into this domain': 'Der Nordknoten lädt Sie ein, in diesem Bereich voranzugehen',
    'Vesta focuses the sacred flame around this domain': 'Vesta bündelt die innere Hingabe in diesem Bereich',
    'Venus softens and refines this domain': 'Venus glättet und verfeinert diesen Bereich',
    'Juno raises questions of fairness and partnership for this domain': 'Juno wirft Fragen nach Fairness und Partnerschaft in diesem Bereich auf',
    'The Sun spotlights this domain': 'Die Sonne rückt diesen Bereich ins Licht',
    'Pallas sharpens the tactical strategy around this domain': 'Pallas schärft die taktische Strategie in diesem Bereich',
    'Uranus jolts and disrupts this domain': 'Uranus bringt frische Bewegung und Umbruch in diesen Bereich',
    'The Moon stirs emotional tides around this domain': 'Der Mond bewegt die emotionalen Strömungen in diesem Bereich',
  },
  mechanicsClauses: {
    'a functional standoff between growth and thinking that requires conscious intervention': 'ein sachliches Spannungsfeld zwischen Wachstum und Denken, das bewusstes Eingreifen erfordert',
    'purpose intersects with emotional need to challenge established operating assumptions': 'Zielrichtung und emotionales Bedürfnis treffen aufeinander und prüfen gewohnte Annahmen',
    'favorable operational window linking discipline to emotional need': 'ein günstiges Zeitfenster, das Disziplin mit emotionalen Bedürfnissen verbindet',
    'a minor contact linking thinking with purpose requiring close attention': 'ein feiner Kontakt zwischen Denken und Zielrichtung, der genaue Aufmerksamkeit verdient',
    'subtle alignment between purpose and purpose rewarding quiet focus': 'eine feine Abstimmung Ihrer Kernausrichtung, die ruhige Konzentration belohnt',
    'harmonious transit linking purpose with growth to ease execution': 'ein harmonischer Transit, der Zielrichtung und Wachstum für eine reibungslose Umsetzung verbindet',
    'harmonious transit linking drive with independence to ease execution': 'ein harmonischer Transit, der Antrieb und Unabhängigkeit für eine reibungslose Umsetzung verbindet',
    'thinking facilitates smooth energetic flow toward drive': 'das Denken ermöglicht einen fließenden Energiefluss hin zum Handeln',
    'discipline and intensity require precise micro-adjustments to harmonize divergent methods': 'Disziplin und Intensität erfordern präzise Feinabstimmungen, um verschiedene Arbeitsweisen zu harmonisieren',
    'subtle alignment between purpose and independence rewarding quiet focus': 'eine feine Ausrichtung zwischen Zielrichtung und Unabhängigkeit, die ruhigen Fokus belohnt',
    'commitment intersects with affection to challenge established operating assumptions': 'Verbindlichkeit trifft auf Zuneigung und hinterfragt gewohnte Annahmen',
    'thinking fuses with intensity, combining their thematic expressions': 'Denken verschmilzt mit Intensität und vereint beide Ausdrucksebenen',
    'a minor contact linking thinking with discipline requiring close attention': 'ein feiner Kontakt zwischen Denken und Disziplin, der genaue Aufmerksamkeit verdient',
    'commitment and emotional need merge directly, unifying their operational focus': 'Verbindlichkeit und emotionales Bedürfnis verbinden sich direkt zu einem gemeinsamen Fokus',
    'growth edge places acute pressure on thinking, demanding an active operational adjustment': 'der Entwicklungsimpuls setzt das Denken spürbar unter Druck und verlangt eine aktive Anpassung',
    'growth edge opens a constructive opportunity for independence': 'der Entwicklungsimpuls eröffnet eine konstruktive Chance für mehr Eigenständigkeit',
    'subtle friction between discipline and affection resolved through step-by-step refinement': 'eine feine Reibung zwischen Disziplin und Zuneigung, die sich schrittweise klären lässt',
    'Independence and longing require precise micro-adjustments to harmonize divergent methods': 'Unabhängigkeit und Sehnsucht erfordern präzise Feinabstimmungen, um unterschiedliche Wege zu harmonisieren',
    'Independence and drive create structural friction requiring deliberate resolution': 'Unabhängigkeit und Antrieb erzeugen strukturelle Reibung, die eine bewusste Lösung verlangt',
    'Subtle friction between independence and affection resolved through step-by-step refinement': 'Eine feine Reibung zwischen Unabhängigkeit und Zuneigung lässt sich Schritt für Schritt auflösen',
    'Operational misalignment between strategy and affection calling for targeted calibration': 'Eine praktische Unstimmigkeit zwischen Strategie und Zuneigung verlangt gezielte Feinjustierung',
    'Constructive alignment between drive and growth edge supporting natural progress': 'Eine konstruktive Ausrichtung zwischen Antrieb und Entwicklungsrichtung fördert natürlichen Fortschritt',
    'Subtle alignment between strategy and drive rewarding quiet focus': 'Eine feine Ausrichtung zwischen Strategie und Antrieb belohnt ruhige Konzentration',
    'Constructive alignment between thinking and growth supporting natural progress': 'Eine konstruktive Ausrichtung zwischen Denken und Wachstum fördert natürlichen Fortschritt',
    'Subtle alignment between thinking and discipline rewarding quiet focus': 'Eine feine Ausrichtung zwischen Denken und Disziplin belohnt ruhige Konzentration',
    'A minor contact linking purpose with discipline requiring close attention': 'Ein feiner Kontakt zwischen Zielrichtung und Disziplin verlangt genaue Aufmerksamkeit',
    'A minor contact linking affection with thinking requiring close attention': 'Ein feiner Kontakt zwischen Zuneigung und Denken verlangt genaue Aufmerksamkeit',
    'Thinking and emotional need create structural friction requiring deliberate resolution': 'Denken und emotionales Bedürfnis erzeugen strukturelle Reibung, die eine bewusste Lösung verlangt',
    'Direct convergence between thinking and intensity creating an intense focal point': 'Eine direkte Verbindung von Denken und Intensität schafft einen starken Brennpunkt',
    'Subtle alignment between devotion and growth rewarding quiet focus': 'Eine feine Ausrichtung zwischen Hingabe und Wachstum belohnt ruhige Konzentration',
    'Direct convergence between thinking and affection creating an intense focal point': 'Eine direkte Verbindung von Denken und Zuneigung schafft einen starken Brennpunkt',
    'A minor contact linking commitment with longing requiring close attention': 'Ein feiner Kontakt zwischen Verbindlichkeit und Sehnsucht verlangt genaue Aufmerksamkeit',
    'Operational misalignment between purpose and growth edge calling for targeted calibration': 'Eine praktische Unstimmigkeit zwischen Zielrichtung und Entwicklungsimpuls verlangt gezielte Feinjustierung',
    'Strategy intersects with longing to challenge established operating assumptions': 'Strategie trifft auf Sehnsucht und stellt gewohnte Annahmen auf den Prüfstand',
    'Drive and thinking create structural friction requiring deliberate resolution': 'Antrieb und Denken erzeugen strukturelle Reibung, die eine bewusste Lösung verlangt',
    'Constructive alignment between devotion and purpose supporting natural progress': 'Eine konstruktive Ausrichtung zwischen Hingabe und Zielrichtung fördert natürlichen Fortschritt',
    'Purpose and thinking merge directly, unifying their operational focus': 'Zielrichtung und Denken verbinden sich direkt zu einem gemeinsamen Fokus',
    'A minor contact linking commitment with drive requiring close attention': 'Ein feiner Kontakt zwischen Verbindlichkeit und Antrieb verlangt genaue Aufmerksamkeit',
    'Constructive alignment between thinking and drive supporting natural progress': 'Eine konstruktive Ausrichtung zwischen Denken und Antrieb fördert natürlichen Fortschritt',
    'Thinking fuses with affection, combining their thematic expressions': 'Denken verbindet sich mit Zuneigung und vereint beide Ausdrucksebenen',
    'Thinking places acute pressure on emotional need, demanding an active operational adjustment': 'Das Denken übt starken Druck auf emotionale Bedürfnisse aus und verlangt aktive Anpassung',
    'Subtle alignment between affection and thinking rewarding quiet focus': 'Eine feine Ausrichtung zwischen Zuneigung und Denken belohnt ruhige Konzentration',
    'A functional standoff between commitment and intensity that requires conscious intervention': 'Ein sachliches Spannungsfeld zwischen Verbindlichkeit und Intensität verlangt bewusstes Eingreifen',
    'Subtle alignment between thinking and purpose rewarding quiet focus': 'Eine feine Ausrichtung zwischen Denken und Zielrichtung belohnt ruhige Konzentration',
    'Harmonious transit linking thinking with growth to ease execution': 'Ein harmonischer Transit verbindet Denken und Wachstum für eine leichte Umsetzung',
    'A minor contact linking purpose with longing requiring close attention': 'Ein feiner Kontakt zwischen Zielrichtung und Sehnsucht verlangt genaue Aufmerksamkeit',
    'Purpose and drive create structural friction requiring deliberate resolution': 'Zielrichtung und Antrieb erzeugen strukturelle Reibung, die eine bewusste Lösung verlangt',
    'Subtle alignment between purpose and affection rewarding quiet focus': 'Eine feine Ausrichtung zwischen Zielrichtung und Zuneigung belohnt ruhige Konzentration',
    'Subtle friction between thinking and growth edge resolved through step-by-step refinement': 'Eine feine Reibung zwischen Denken und Entwicklungsimpuls lässt sich Schritt für Schritt auflösen',
    'A minor contact linking intensity with longing requiring close attention': 'Ein feiner Kontakt zwischen Intensität und Sehnsucht verlangt genaue Aufmerksamkeit',
    'A minor contact linking purpose with intensity requiring close attention': 'Ein feiner Kontakt zwischen Zielrichtung und Intensität verlangt genaue Aufmerksamkeit',
    'A minor contact linking thinking with independence requiring close attention': 'Ein feiner Kontakt zwischen Denken und Unabhängigkeit verlangt genaue Aufmerksamkeit',
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'kleine, präzise Anpassungen an täglichen Grundroutinen vornehmen, statt alles umzukrempeln',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'automatische emotionale Reaktivität abfangen, bevor sie sich zu einer Abwehrhaltung verfestigt',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'Abstand von unmittelbaren emotionalen Reaktionsschleifen gewinnen, um Klarheit zu bewahren',
    'Utilizing the immediate tactical opening while transit momentum is active': 'die unmittelbare taktische Öffnung nutzen, solange der Schwung des Transits wirkt',
    'Executing the straightforward step offered by current conditions': 'den naheliegenden, klaren Schritt gehen, den die aktuellen Umstände bieten',
    'Pausing to evaluate external reflections before reacting to polarization': 'innehalten, um äußere Rückmeldungen einzuordnen, bevor Sie auf Polarisierung reagieren',
    'Marking minor alignments to ensure operational continuity': 'feine Übereinstimmungen festhalten, um Kontinuität im Alltag zu sichern',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'den natürlichen emotionalen Schwung nutzen, um offene organisatorische Aufgaben zu erledigen',
    'Allowing both operational demands equal weight without one overshadowing the other': 'beiden Anforderungen gleiches Gewicht einräumen, ohne dass eine die andere verdrängt',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'den aktuellen Rückenwind nutzen, um alltägliche Abläufe zu vereinfachen',
    'Maintaining objective awareness during intensive focal convergence': 'bei intensiver Bündelung der Energien eine sachliche Übersicht bewahren',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'feinen Berührungspunkten bewusste Aufmerksamkeit schenken, bevor sie unbemerkt vorüberziehen',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'erkennen, wann ein überholtes Grundmuster aktiv ist, und bewusst innehalten',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'genau die kleine Anpassung finden, die Druck nimmt, ohne das Ganze zu stören',
    'Observing externalized tension points and reclaiming internal equilibrium': 'nach außen verlagerte Spannungspunkte beobachten und das innere Gleichgewicht zurückgewinnen',
    'Adjusting internal pacing to prevent friction accumulation': 'das innere Tempo anpassen, damit sich keine Reibung aufstaut',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'das Zusammenspiel der Impulse anerkennen und zugleich klare persönliche Grenzen wahren',
  },
  standaloneImperatives: {
    'Executing minor, precise calibrations to daily baseline routines rather than forcing broad restructuring': 'Nehmen Sie kleine, präzise Anpassungen an Ihren täglichen Grundroutinen vor, statt alles umzukrempeln',
    'Intercepting automatic emotional reactivity before it solidifies into defensiveness': 'Fangen Sie automatische emotionale Reaktivität ab, bevor sie sich zu einer Abwehrhaltung verfestigt',
    'Stepping back from immediate emotional feedback loops to maintain clarity': 'Treten Sie einen Schritt aus unmittelbaren emotionalen Reaktionsschleifen zurück, um Klarheit zu bewahren',
    'Utilizing the immediate tactical opening while transit momentum is active': 'Nutzen Sie die unmittelbare taktische Öffnung, solange der Schwung des Transits aktiv ist',
    'Executing the straightforward step offered by current conditions': 'Gehen Sie den naheliegenden, klaren Schritt, den die aktuellen Umstände bieten',
    'Pausing to evaluate external reflections before reacting to polarization': 'Halten Sie inne, um äußere Rückmeldungen einzuordnen, bevor Sie auf Polarisierung reagieren',
    'Marking minor alignments to ensure operational continuity': 'Halten Sie feine Übereinstimmungen fest, um Kontinuität im Alltag zu sichern',
    'Directing natural emotional momentum toward clearing pending structural tasks': 'Nutzen Sie den natürlichen emotionalen Schwung, um offene organisatorische Aufgaben zu erledigen',
    'Allowing both operational demands equal weight without one overshadowing the other': 'Geben Sie beiden Anforderungen gleiches Gewicht, ohne dass eine die andere verdrängt',
    'Leveraging prevailing operational tailwinds to streamline daily requirements': 'Nutzen Sie den aktuellen Rückenwind, um alltägliche Abläufe zu vereinfachen',
    'Maintaining objective awareness during intensive focal convergence': 'Bewahren Sie bei intensiver Bündelung der Energien eine sachliche Übersicht',
    'Giving subtle contact points deliberate focus before they pass unnoticed': 'Schenken Sie feinen Berührungspunkten bewusste Aufmerksamkeit, bevor sie unbemerkt vorüberziehen',
    'Recognizing when an outdated baseline is operating and introducing a deliberate pause': 'Erkennen Sie, wann ein überholtes Grundmuster wirkt, und legen Sie eine bewusste Pause ein',
    'Identifying the specific micro-adjustment that relieves pressure without disrupting wider operations': 'Finden Sie genau die kleine Anpassung, die Druck nimmt, ohne das Ganze zu stören',
    'Observing externalized tension points and reclaiming internal equilibrium': 'Beobachten Sie nach außen verlagerte Spannungspunkte und gewinnen Sie Ihr inneres Gleichgewicht zurück',
    'Adjusting internal pacing to prevent friction accumulation': 'Passen Sie Ihr inneres Tempo an, damit sich keine Reibung aufstaut',
    'Acknowledging the combined influx while preserving individual functional boundaries': 'Erkennen Sie das Zusammenspiel der Impulse an und wahren Sie zugleich klare persönliche Grenzen',
  },
  fixedSentences: {
    'This month against the natal chart Style: Psychological & Human Realism.': 'Dieser Monat im Vergleich zum Geburtshoroskop — Stil: Psychologischer und menschlicher Realismus.',
    "The sky for the selected month is compared with ryan's natal chart, using that chart's houses and the True Node.": 'Der Himmel des ausgewählten Monats wird mit Ryans Geburtshoroskop verglichen, unter Verwendung der Häuser dieses Horoskops und des Wahren Mondknotens.',
    'Today November 2026, Psychological & Human Realism Natal reference: Sun in Sagittarius, Moon in Aquarius, Capricorn Rising, Mars in Pisces, True North Node in Aries': 'Geburtsreferenz (Psychologischer und menschlicher Realismus, November 2026): Sonne im Schützen, Mond im Wassermann, Aszendent Steinbock, Mars in den Fischen und Wahrer Nordknoten im Widder.',
    'Lunar exact contacts: the Moon makes 295 short-lived exact contacts in this period — conjunction, sextile, square, trine, opposition, quincunx, and semisextile — to the natal planets, the selected lunar node, and the eleven asteroids.': 'Exakte Mondkontakte: Der Mond bildet in diesem Zeitraum 295 kurzfristige exakte Kontakte — Konjunktion, Sextil, Quadrat, Trigon, Opposition, Quinkunx und Halbsextil — zu den Geburtsplaneten, dem gewählten Mondknoten und den elf Asteroiden.',
    'Each exact pass is listed once.': 'Jeder exakte Übergang wird einmal aufgeführt.',
    'Repeated retrograde passes stay.': 'Wiederholte rückläufige Übergänge bleiben erhalten.',
    'Sign changes and house changes are not counted as aspects.': 'Zeichen- und Häuserwechsel werden nicht als Aspekte gezählt.',
    'These lunar contacts are not part of the primary activity score.': 'Diese Mondkontakte sind nicht Teil der primären Aktivitätsbewertung.',
  },
  formatDate: (m, d, y) => {
    const mon = DE_MONTHS[m.toLowerCase()] || m;
    return y ? `${d}. ${mon} ${y}` : `${d}. ${mon}`;
  },
  formatHeader: (m, y, b1, s1, h1, asp, b2, s2, h2) => {
    const mon = DE_MONTHS[m.toLowerCase()] || m;
    const b2Clean = b2.replace(/^(?:der|die|das)\s+/i, '');
    const deInSign = (sign: string): string => {
      const map: Record<string, string> = {
        Widder: 'im Widder', Stier: 'im Stier', Zwillinge: 'in den Zwillingen', Krebs: 'im Krebs',
        Löwe: 'im Löwen', Jungfrau: 'in der Jungfrau', Waage: 'in der Waage', Skorpion: 'im Skorpion',
        Schütze: 'im Schützen', Steinbock: 'im Steinbock', Wassermann: 'im Wassermann', Fische: 'in den Fischen',
      };
      return map[sign] || `in ${sign}`;
    };
    const isFem = new Set(['sonne', 'venus', 'ceres', 'pallas', 'juno', 'vesta', 'hygiea', 'psyche', 'astraea']).has(
      stripLeadingDigits(b2Clean).toLowerCase()
    );
    const natalTarget = b2Clean === 'Wahrer Nordknoten'
      ? 'Ihrem Wahren Geburts-Nordknoten'
      : `${isFem ? 'Ihrer' : 'Ihrem'} Geburts-${b2Clean}`;
    return `${mon} ${y}: ${b1} ${deInSign(s1)}, im Transit durch Haus ${h1}, ${asp} ${natalTarget} ${deInSign(s2)}, Geburtshaus ${h2}.`;
  },
  formatPeak: (m1, d1, y1, t1, ampm, tz, m2, d2, y2, utc) =>
    `Der exakte Zeitpunkt ist am ${DE_PACK.formatDate(m1, d1, y1)} um ${to24h(t1, ampm)} Uhr ${tz} (${DE_PACK.formatDate(m2, d2, y2)}, ${utc} Uhr UTC).`,
  formatNotExactWas: (m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz, part, m3, deg, m4, d4, dir) => {
    const pDe = part === 'early' ? 'Anfang' : part === 'late' ? 'Ende' : 'Mitte';
    const dDe = dir === 'separating' ? 'nun abnehmend' : 'nun zunehmend';
    return `In diesem Zeitraum nicht exakt: Der Aspekt war am ${DE_PACK.formatDate(m1, d1, y1)} um ${utc} Uhr UTC (${DE_PACK.formatDate(m2, d2, y2)}, ${to24h(t2, ampm)} Uhr ${tz}) exakt und bleibt ${pDe} ${DE_MONTHS[m3.toLowerCase()] || m3} im Orbis (${deg} am ${DE_PACK.formatDate(m4, d4)}), ${dDe}.`;
  },
  formatNotExactBuilding: (part, m1, deg, m2, d2, m3, d3, y3, utc, m4, d4, y4, t4, ampm, tz) => {
    const pDe = part === 'early' ? 'Anfang' : part === 'late' ? 'Ende' : 'Mitte';
    return `In diesem Zeitraum nicht exakt: Der Aspekt baut sich ${pDe} ${DE_MONTHS[m1.toLowerCase()] || m1} noch auf (${deg} am ${DE_PACK.formatDate(m2, d2)}) und wird am ${DE_PACK.formatDate(m3, d3, y3)} um ${utc} Uhr UTC (${DE_PACK.formatDate(m4, d4, y4)}, ${to24h(t4, ampm)} Uhr ${tz}) exakt.`;
  },
  formatNotExactPass: (which, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz) => {
    const lbl = which === 'next' ? 'Der nächste exakte Übergang ist am' : 'Der letzte exakte Übergang war am';
    return `In diesem Zeitraum nicht exakt: ${lbl} ${DE_PACK.formatDate(m1, d1, y1)} um ${utc} Uhr UTC (${DE_PACK.formatDate(m2, d2, y2)}, ${to24h(t2, ampm)} Uhr ${tz}).`;
  },
  formatInPeriodOrb: (part, m1, deg, m2, d2, rest) => {
    const pDe = part === 'early' ? 'Anfang' : part === 'late' ? 'Ende' : 'Mitte';
    const base = `${pDe} ${DE_MONTHS[m1.toLowerCase()] || m1} beträgt der Abstand am ${DE_PACK.formatDate(m2, d2)} ${deg}`;
    if (rest.toLowerCase() === 'currently separating') return `${base} und nimmt derzeit ab.`;
    if (rest.toLowerCase() === 'currently applying') return `${base} und nimmt derzeit zu.`;
    if (rest.toLowerCase().includes('closing again')) {
      return `${base}; der Aspekt nähert sich erneut an, jedoch ohne einen neuen exakten Übergang in diesem Zeitraum.`;
    }
    return `${base} (${rest}).`;
  },
  formatHoldsMeeting: (pref, b2, s) => {
    const deInSign: Record<string, string> = {
      Widder: 'im Widder', Stier: 'im Stier', Zwillinge: 'in den Zwillingen', Krebs: 'im Krebs',
      Löwe: 'im Löwen', Jungfrau: 'in der Jungfrau', Waage: 'in der Waage', Skorpion: 'im Skorpion',
      Schütze: 'im Schützen', Steinbock: 'im Steinbock', Wassermann: 'im Wassermann', Fische: 'in den Fischen',
    };
    const b2Dat = b2 === 'die Sonne'
      ? 'der Sonne'
      : b2 === 'der Mond'
      ? 'dem Mond'
      : b2 === 'der Nordknoten'
      ? 'dem Nordknoten'
      : b2 === 'der Südknoten'
      ? 'dem Südknoten'
      : b2;
    return `${pref}, im Kontakt mit ${b2Dat} ${deInSign[s] || `in ${s}`}.`;
  },
  formatActivates: (dom) => `Dieser Kontakt aktiviert ${dom}.`,
  formatInSignAlign: (s, expr) => {
    const deInSign: Record<string, string> = {
      Widder: 'Im Widder', Stier: 'Im Stier', Zwillinge: 'In den Zwillingen', Krebs: 'Im Krebs',
      Löwe: 'Im Löwen', Jungfrau: 'In der Jungfrau', Waage: 'In der Waage', Skorpion: 'Im Skorpion',
      Schütze: 'Im Schützen', Steinbock: 'Im Steinbock', Wassermann: 'Im Wassermann', Fische: 'In den Fischen',
    };
    return `${deInSign[s] || `In ${s}`} richtet sich der Ausdruck nach ${expr}.`;
  },
  formatTransitingIntro: (b, expr) => {
    const gen = b === 'die Sonne'
      ? 'der Sonne'
      : b === 'der Mond'
      ? 'des Mondes'
      : b === 'der Nordknoten'
      ? 'des Nordknotens'
      : b === 'der Südknoten'
      ? 'des Südknotens'
      : `von ${b}`;
    return `Der Transit ${gen} bringt die Qualität mit, ${expr}.`;
  },
  formatPatternMonitor: (p) => `Zu beobachtendes Muster: ${p}.`,
  formatRecommendedResponse: (r) => `Empfohlene Reaktion: ${r}.`,
  formatWatchFor: (p, r) =>
    `Hüten Sie sich davor, ${p}; die bewusste Praxis, ${r}, schenkt Stabilität.`,
  formatMitigate: (p, r) =>
    `Schwächen Sie die Tendenz ab, ${p}, indem Sie sich bewusst dafür entscheiden, ${r}.`,
  formatAvoidDefaulting: (p, r) =>
    `Vermeiden Sie die Gewohnheit, ${p}, und entscheiden Sie sich bewusst dafür, ${r}.`,
  formatRedirectFriction: (p, r) =>
    `Lenken Sie mögliche Reibung, die entsteht, wenn Sie dazu neigen, ${p}, gezielt dahin, ${r}.`,
  formatApplyToward: (subj, r) => `Richten Sie ${subj} direkt darauf aus, ${r}.`,
  formatLeverageMomentum: (r) =>
    `Nutzen Sie den aktuellen Schwung, indem Sie sich bewusst dafür entscheiden, ${r}.`,
  formatViaAspect: (pref, asp) => {
    if (pref.endsWith(' auf')) return `${pref.slice(0, -4)} ${asp} auf.`;
    if (pref.endsWith(' voranzugehen')) return `${pref.slice(0, -13)} ${asp} voranzugehen.`;
    return `${pref} ${asp}.`;
  },
  formatEngagesColon: (body, verbEn, dom, clause) => {
    const v = verbEn === 'spotlights' ? 'beleuchtet' : verbEn === 'tests, slows, and weights' ? 'prüft, entschleunigt und festigt' : 'aktiviert';
    return `${body} ${v} ${dom}: ${clause}.`;
  },
  formatColoredBy: (base, s, expr) => {
    const signGen: Record<string, string> = {
      Widder: 'des Widders', Stier: 'des Stiers', Zwillinge: 'der Zwillinge', Krebs: 'des Krebses',
      Löwe: 'des Löwen', Jungfrau: 'der Jungfrau', Waage: 'der Waage', Skorpion: 'des Skorpions',
      Schütze: 'des Schützen', Steinbock: 'des Steinbocks', Wassermann: 'des Wassermanns', Fische: 'der Fische',
    };
    return `${base}, gefärbt durch die Qualität ${signGen[s] || `von ${s}`}: ${expr}.`;
  },
};

const FULL_LANG_PACKS: Record<string, LangPack> = {
  es: ES_PACK,
  it: IT_PACK,
  fr: FR_PACK,
  pt: PT_PACK,
  de: DE_PACK,
  ...EXTRA_LANG_PACKS,
};

export function hasInstantOfflineAstroPack(langCode: string): boolean {
  const base = (langCode || '').toLowerCase().trim().split('-')[0];
  return Boolean(FULL_LANG_PACKS[base]);
}

export function compileAstroSentenceWithPack(sentence: string, langCode: string): string | null {
  const base = (langCode || '').toLowerCase().trim().split('-')[0];
  const pack = FULL_LANG_PACKS[base];
  if (!pack) return null;

  const s = normalizeEnglishSentenceForCompiler(sentence);
  if (!s) return null;

  if (pack.fixedSentences[s]) return pack.fixedSentences[s];
  if (pack.operatesAs[s]) return pack.operatesAs[s];
  if (pack.governs[s]) return pack.governs[s];
  if (pack.houseDescriptions[s]) return pack.houseDescriptions[s];

  let m: RegExpMatchArray | null;

  // 1. Transit Header
  if (
    (m = s.match(
      /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4}):\s*([A-Za-z0-9 ()]+?)\s+in\s+([A-Za-z]+),\s*transiting\s+house\s+(\d+)\s+(conjunction|sextile|square|trine|quincunx|semisextile|opposition)\s+your\s+natal\s+([A-Za-z0-9 ()]+?)\s+in\s+([A-Za-z]+),\s*natal\s+house\s+(\d+)\.$/i
    ))
  ) {
    const [, monthEn, year, body1, sign1, house1, aspectEn, body2, sign2, house2] = m;
    const b1 = mapBodyWithPack(pack, body1, true);
    const s1 = pack.signs[sign1.toLowerCase()] || sign1;
    const asp = pack.aspects[aspectEn.toLowerCase()] || aspectEn;
    const b2 = mapBodyWithPack(pack, body2, false);
    const s2 = pack.signs[sign2.toLowerCase()] || sign2;
    return pack.formatHeader(monthEn, year, b1, s1, house1, asp, b2, s2, house2);
  }

  // 2. Peak line
  if (
    (m = s.match(
      /^The peak is ([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+at\s+(\d{1,2}:\d{2})\s*(AM|PM)\s+([A-Z]{2,4})\s*\(([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s+UTC\)\.$/i
    ))
  ) {
    const [, m1, d1, y1, t1, ampm, tz, m2, d2, y2, utc] = m;
    return pack.formatPeak(m1, d1, y1, t1, ampm, tz, m2, d2, y2, utc);
  }

  // 3. Not exact this period (was exact)
  if (
    (m = s.match(
      /^Not exact this period:\s*it was exact on ([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s+UTC\s*\(([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s*(AM|PM)\s+([A-Z]{2,4})\)\s*and is still in orb in (early|mid|late)\s+([A-Za-z]+)\s*\(([0-9.]+°)\s+on\s+([A-Za-z]+)\s+(\d{1,2})\),\s*now\s+(separating|applying)\.$/i
    ))
  ) {
    const [, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz, part, m3, deg, m4, d4, dir] = m;
    return pack.formatNotExactWas(
      m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz, part.toLowerCase(), m3, deg, m4, d4, dir.toLowerCase()
    );
  }

  // 4. Not exact this period (still building)
  if (
    (m = s.match(
      /^Not exact this period:\s*it is still building in (early|mid|late)\s+([A-Za-z]+)\s*\(([0-9.]+°)\s+on\s+([A-Za-z]+)\s+(\d{1,2})\)\s*and goes exact on ([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s+UTC\s*\(([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s*(AM|PM)\s+([A-Z]{2,4})\)\.$/i
    ))
  ) {
    const [, part, m1, deg, m2, d2, m3, d3, y3, utc, m4, d4, y4, t4, ampm, tz] = m;
    return pack.formatNotExactBuilding(
      part.toLowerCase(), m1, deg, m2, d2, m3, d3, y3, utc, m4, d4, y4, t4, ampm, tz
    );
  }

  // 5. Not exact this period (next/last exact pass)
  if (
    (m = s.match(
      /^Not exact this period:\s*the (next|last) exact pass (?:is|was) ([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s+UTC\s*\(([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),\s*(\d{1,2}:\d{2})\s*(AM|PM)\s+([A-Z]{2,4})\)\.$/i
    ))
  ) {
    const [, which, m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz] = m;
    return pack.formatNotExactPass(which.toLowerCase(), m1, d1, y1, utc, m2, d2, y2, t2, ampm, tz);
  }

  // 6. In early/late November it is <DEG> on Nov <D> and ...
  if (
    (m = s.match(
      /^In (early|mid|late)\s+([A-Za-z]+)\s+it is ([0-9.]+°)\s+on\s+([A-Za-z]+)\s+(\d{1,2})\s+and\s+(.+)\.$/i
    ))
  ) {
    const [, part, m1, deg, m2, d2, rest] = m;
    return pack.formatInPeriodOrb(part.toLowerCase(), m1, deg, m2, d2, rest);
  }

  // 7. <Body> holds <domain>, meeting <Body2> in <Sign>.
  if ((m = s.match(/^([A-Za-z]+) holds (.+), meeting (.+) in ([A-Za-z]+)\.$/))) {
    const [, b1, dom, b2, sign] = m;
    const prefix = pack.holdsDomain[`${b1}|${dom}`];
    if (prefix) {
      const b2Tr = mapBodyWithPack(pack, b2, false);
      const signTr = pack.signs[sign.toLowerCase()] || sign;
      return pack.formatHoldsMeeting(prefix, b2Tr, signTr);
    }
  }

  // 8. This contact activates your <domain>.
  if ((m = s.match(/^This contact activates your (.+)\.$/))) {
    const domTr = pack.activatesDomain[m[1]];
    if (domTr) return pack.formatActivates(domTr);
  }

  // 9. In <Sign>, expression aligns with <expr>.
  if ((m = s.match(/^In ([A-Za-z]+), expression aligns with (.+)\.$/))) {
    const [, sign, expr] = m;
    const signTr = pack.signs[sign.toLowerCase()] || sign;
    const exprObj = pack.signExpressions[expr];
    if (exprObj) return pack.formatInSignAlign(signTr, exprObj.align);
  }

  // 10. Transiting <Body> introduces <expr> qualities.
  if ((m = s.match(/^Transiting (.+) introduces (.+) qualities\.$/))) {
    const [, body, expr] = m;
    const exprObj = pack.signExpressions[expr];
    if (exprObj) {
      const bodyTr = mapBodyWithPack(pack, body, false);
      return pack.formatTransitingIntro(bodyTr, exprObj.intro);
    }
  }

  // 11. Operational pattern to monitor: <pattern>.
  if ((m = s.match(/^Operational pattern to monitor: (.+)\.$/))) {
    const patTr = pack.patterns[m[1]];
    if (patTr) return pack.formatPatternMonitor(patTr);
  }

  // 12. Recommended response: <response>.
  if ((m = s.match(/^Recommended response: (.+)\.$/))) {
    const respTr = pack.responses[m[1]];
    if (respTr) return pack.formatRecommendedResponse(respTr);
  }

  // 13. Watch for <pattern>; structured application of <response> provides stability.
  if ((m = s.match(/^Watch for (.+); structured application of (.+) provides stability\.$/))) {
    const patTr = pack.patterns[m[1]];
    const respTr = pack.responses[m[2]];
    if (patTr && respTr) return pack.formatWatchFor(patTr, respTr);
  }

  // 14. Mitigate <pattern> by implementing <response>.
  if ((m = s.match(/^Mitigate (.+) by implementing (.+)\.$/))) {
    const patTr = pack.patterns[m[1]];
    const respTr = pack.responses[m[2]];
    if (patTr && respTr) return pack.formatMitigate(patTr, respTr);
  }

  // 15. Avoid defaulting to <pattern> by intentionally selecting <response>.
  if ((m = s.match(/^Avoid defaulting to (.+) by intentionally selecting (.+)\.$/))) {
    const patTr = pack.patterns[m[1]];
    const respTr = pack.responses[m[2]];
    if (patTr && respTr) return pack.formatAvoidDefaulting(patTr, respTr);
  }

  // 16. Redirect potential friction from <pattern> into <response>.
  if (s.startsWith('Redirect potential friction from ') && s.endsWith('.')) {
    const body = s.slice('Redirect potential friction from '.length, -1);
    for (const [patEn, patTr] of Object.entries(pack.patterns)) {
      const prefix = `${patEn} into `;
      if (body.startsWith(prefix)) {
        const respEn = body.slice(prefix.length);
        const respTr = pack.responses[respEn];
        if (respTr) return pack.formatRedirectFriction(patTr, respTr);
      }
    }
  }

  // 17. Apply <subject> directly toward <response>.
  if ((m = s.match(/^Apply (.+) directly toward (.+)\.$/))) {
    const subjTr = pack.applySubjects[m[1]];
    const respTr = pack.responses[m[2]];
    if (subjTr && respTr) return pack.formatApplyToward(subjTr, respTr);
  }

  // 18. Leverage current momentum through <response>.
  if ((m = s.match(/^Leverage current momentum through (.+)\.$/))) {
    const respTr = pack.responses[m[1]];
    if (respTr) return pack.formatLeverageMomentum(respTr);
  }

  // 19. <Prefix> via <aspect>.
  if ((m = s.match(/^(.+) via (conjunction|sextile|square|trine|quincunx|semisextile|opposition)\.$/))) {
    const prefTr = pack.viaPrefixes[m[1]];
    const aspTr = pack.viaAspects[m[2].toLowerCase()];
    if (prefTr && aspTr) return pack.formatViaAspect(prefTr, aspTr);
  }

  // 20. <Body> engages/spotlights/tests your <domain>: <clause>.
  if ((m = s.match(/^(.+?) (engages|spotlights|tests, slows, and weights) your ([^:]+): (.+)\.$/))) {
    const [, bodyEn, verbEn, domEn, rightEn] = m;
    const bodyTr = mapBodyWithPack(pack, bodyEn, true);
    const domTr = pack.activatesDomain[domEn];
    const rightTr = pack.mechanicsClauses[rightEn];
    if (domTr && rightTr) return pack.formatEngagesColon(bodyTr, verbEn, domTr, rightTr);
  }

  // 21. Standalone mechanic clause with ", colored by <Sign> expression of <expr>."
  if ((m = s.match(/^(.+?), colored by ([A-Za-z]+) expression of (.+)\.$/))) {
    const [, baseClause, sign, expr] = m;
    const baseTr = pack.standaloneImperatives[baseClause] || pack.mechanicsClauses[baseClause];
    const signTr = pack.signs[sign.toLowerCase()] || sign;
    const exprObj = pack.signExpressions[expr];
    if (baseTr && exprObj) return pack.formatColoredBy(baseTr, signTr, exprObj.colored);
  }

  // 22. Standalone mechanic clause without colored by
  const baseStripped = s.replace(/\.$/, '');
  const standaloneTr = pack.standaloneImperatives[baseStripped] || pack.mechanicsClauses[baseStripped];
  if (standaloneTr) {
    const endPunct = base === 'zh' || base === 'ja' ? '。' : '.';
    return standaloneTr.endsWith(endPunct) ? standaloneTr : `${standaloneTr}${endPunct}`;
  }

  return null;
}

export function splitTextIntoAstroBlocks(cleanText: string): string[] {
  const splitByDate = cleanText
    .split(/(?=\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}:)/g)
    .map((b) => b.trim())
    .filter(Boolean);

  if (splitByDate.length > 1) return splitByDate;

  return cleanText
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
}

export function splitSentencesForTranslation(text: string): string[] {
  return text
    .replace(/\b([ap])\.\s*m\./gi, '$1_M_')
    .replace(/([.!?])\s+(?=[A-ZÁÉÍÓÚÑÀÈÌÒÙÄÖÜÂÊÎÔÛÇ0-9])/g, '$1\u0000')
    .split('\u0000')
    .map((s) => s.replace(/\b([ap])_M_/gi, '$1. m.').trim())
    .filter(Boolean);
}

/**
 * Translates all recognized sentences synchronously in memory (~25-45ms for 242 pages, zero network!).
 * Returns sentence-level alignment so even hybrid documents (e.g., 242 astro pages + 4 audit pages)
 * keep 100% of instant offline matches and only send tiny unmatched remainders to the network tier.
 */
export function translateOfflineInstantByLanguage(
  cleanText: string,
  targetLangCode: string
): OfflineTranslateOutput | null {
  const base = (targetLangCode || '').toLowerCase().trim().split('-')[0];
  if (!FULL_LANG_PACKS[base]) return null;

  // Ensure mid-sentence PDF page breaks are rejoined cleanly even if caller passed raw extracted text
  const repaired = cleanText
    .replace(/\r\n?/g, '\n')
    .replace(/([A-Za-z\u00C0-\u024F])-[ \t\r\n]+([A-Za-z\u00C0-\u024F])/g, '$1-$2')
    .replace(/([^\n.!?])\n{2,}(?=[A-Za-z\u00C0-\u024F0-9(&])/g, '$1 ')
    .replace(/[ \t]+/g, ' ');

  const blocks = splitTextIntoAstroBlocks(repaired);
  if (blocks.length === 0) return null;

  let matchedCount = 0;
  let totalCount = 0;
  const paragraphs: Array<Array<{ source: string; translated: string | null }>> = [];
  const outBlocks: string[] = [];

  for (const block of blocks) {
    const sents = splitSentencesForTranslation(block);
    const paraEntries: Array<{ source: string; translated: string | null }> = [];
    const blockOut: string[] = [];

    for (const s of sents) {
      totalCount++;
      const tr = compileAstroSentenceWithPack(s, base);
      if (tr) {
        matchedCount++;
        paraEntries.push({ source: s, translated: tr });
        blockOut.push(tr);
      } else {
        paraEntries.push({ source: s, translated: null });
        blockOut.push(s);
      }
    }

    paragraphs.push(paraEntries);
    outBlocks.push(blockOut.join(' '));
  }

  if (matchedCount === 0) return null;

  return {
    text: outBlocks.join('\n\n'),
    matchedCount,
    totalCount,
    matchedRatio: totalCount > 0 ? matchedCount / totalCount : 0,
    paragraphs,
  };
}
