import { ALCOHOL_STRIPE_TAX_CODES } from '../food/drink-classification.util';
import type { FeedInventoryRow } from './facebook-catalog-csv.util';

export type MetaFeedExclusionReason =
  | 'counterfeit'
  | 'alcohol'
  | 'medical_alcohol'
  | 'tobacco'
  | 'weapons'
  | 'drugs'
  | 'adult';

/** Patterns are written against normalized text: lowercase, no accents or punctuation. */
function pattern(parts: string[], global = false): RegExp {
  return new RegExp(`(?:^| )(?:${parts.join('|')})(?= |$)`, global ? 'g' : '');
}

function has(text: string, re: RegExp): boolean {
  re.lastIndex = 0;
  return re.test(text);
}

function normalize(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\b0[.,]0+(?=\s*%|\s|$)/g, '0')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/['’`]/g, '')
    .replace(/%/g, ' percent ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Remove only the matched phrase, preserving neighbouring words for later checks. */
function strip(text: string, re: RegExp): string {
  return text
    .replace(re, (m) => (m.startsWith(' ') ? ' ' : ''))
    .replace(/ +/g, ' ')
    .trim();
}

const ALCOHOL_WORDS = [
  'alcohols?',
  'alcoholic',
  'alcools?',
  'alcoolisee?s?',
  'alcoolises',
  'wines?',
  'vins?',
  'beers?',
  'bieres?',
  'whisk(?:e)?ys?',
  'scotch whisky',
  'vodkas?',
  'gins?',
  'rums?',
  'rhums?',
  'cognacs?',
  'champagnes?',
  'liquors?',
  'liqueurs?',
  'distilled spirits',
  'spiritueux',
  'brand(?:y|ies)',
  'tequilas?',
  'mezcal',
  'absinthe',
  'vermouths?',
  'prosecco',
  'cava',
  'merlots?',
  'cabernet(?: sauvignon)?',
  'chardonnay',
  'sauvignon blanc',
  'pinot (?:noir|grigio|gris)',
  'riesling',
  'moscato',
  'spumante',
  'syrah',
  'shiraz',
  'malbec',
  'sangiovese',
  'zinfandel',
  'bourbons?',
  'hard ciders?',
  'hard seltzers?',
  'cidres? (?:alcoolise|brut)',
  'palm wine',
  'sangria',
  'lagers?',
  'irish cream',
  'creme de cassis',
  'jack daniels?',
  'moet(?: et)? chandon',
  'moet',
  'veuve clicquot',
  'dom perignon',
  'hennessy',
  'remy martin',
  'martell',
  'courvoisier',
  'johnnie walker',
  'chivas regal',
  'jameson',
  'jamesons',
  'glenmorangie',
  'glenfiddich',
  'macallan',
  'smirnoff',
  'absolut vodka',
  'bacardi',
  'captain morgan',
  'baileys',
  'amarula',
  'heineken',
  'guinness',
  'corona extra',
  'budweiser',
  'carlsberg',
  'desperados',
  'ruinart',
  'calvet',
  'calvert',
  'aperol',
  'jagermeister',
  'kahlua',
].join('|');

const ALCOHOL = pattern([ALCOHOL_WORDS]);

const NON_ALCOHOLIC_TERMS = [
  'non ?alcohol(?:ic)?',
  'alcohol free',
  'free (?:of|from) alcohol',
  'sans alcools?',
  'non alcoolisee?s?',
  'non alcoolises',
  'non alcoolique',
  '(?:zero|0) ?(?:percent )?(?:alcohol|alcool)',
  '(?:alcohol|alcool) (?:zero|0)(?: percent)?',
  'de ?alcoholi[sz]ed',
  'desalcoolisee?s?',
  'desalcoolises',
  '(?:does not|dont|doesnt|do not) contain (?:any )?alcohol',
  'contains no alcohol',
  'no alcohol',
  'ne contient pas dalcool',
  'ne contient aucun alcool',
  'aucun alcool',
  'effets de lalcool',
  'effects of alcohol',
];
const NON_ALCOHOLIC_DECLARATION = pattern(
  NON_ALCOHOLIC_TERMS.filter(
    (t) => !t.startsWith('effets') && !t.startsWith('effects')
  )
);

const ALCOHOL_ACCESSORY_NOUNS =
  'glass(?:es)?|flutes?|mugs?|steins?|cups?|openers?|stoppers?|racks?|fridges?|' +
  'refrigerators?|coolers?|cellars?|cabinets?|decanters?|aerators?|holders?|' +
  'carriers?|dispensers?|taps?|shakers?|accessories|accessory|charms?|' +
  'thermometers?|preservers?|pumps?|pourers?|storage|shel(?:f|ves)|' +
  'making|brewing|pong|vinegar|stain removers?';

const SAFE_ALCOHOL_PHRASES = pattern(
  [
    ...NON_ALCOHOLIC_TERMS,
    '(?:ginger|root|birch) beers?',
    'bieres? (?:de|au) gingembre',
    '(?:red |white |rose )?(?:wine|wines|beer|beers|champagne|whisky|whiskey|liquor|cocktail|spirits|vodka|gin) (?:(?:bottle|bottles) )?(?:' +
      ALCOHOL_ACCESSORY_NOUNS +
      ')',
    '(?:wine|whisky|whiskey|beer|champagne) (?:and )?(?:liquor|champagne|beer|wine) (?:' +
      ALCOHOL_ACCESSORY_NOUNS +
      ')',
    'empty (?:wine|beer|champagne|liquor|whisky|whiskey) bottles?',
    'bouteilles? (?:de )?(?:vin|biere|champagne|whisky|whiskey) vides?',
    '(?:verres?|flutes?|choppes?|mugs?|tasses?|carafes?|decanteurs?|caves?|frigos?|refrigerateurs?|armoires?|supports?|rangs?|bouchons?|ouvre|accessoires?|vinaigres?|seaus?|seaux?) (?:a|de|du|pour|au|aux) (?:le |la |les )?(?:vins?|bieres?|champagnes?|whisk(?:e)?ys?|alcools?|spiritueux)',
    '(?:rouge|couleur|coloris|teinte) (?:de )?vin',
    'wine (?:red|colou?red|tone)',
    '(?:bourbon) vanilla',
    'vanille (?:de )?bourbon',
    '(?:absinthe) fountains?',
    '(?:liquor|wine|beer|champagne) (?:beer|wine|champagne|liquor) (?:dispensers?|glasses|cabinets?|fridges?)',
    '(?:wine|beer|alcohol|coffee) stains?',
    'holy spirits?',
    '0 percent (?:abv|vol)',
    '(?:beer|beer|wine|biere|vin|heineken|lager) 0 percent',
    '0 percent (?:beer|wine|biere|vin|lager)',
  ],
  true
);

const MEDICAL_ALCOHOL = pattern([
  'rubbing alcohol',
  'isopropyl(?:ic)? alcohol',
  'isopropanol',
  'surgical alcohol',
  'medical alcohol',
  'antiseptic alcohol',
  'alcohol (?:swabs?|wipes?|pads?)',
  'alcool (?:a friction|isopropylique|chirurgical|medical|antiseptique|modifie)',
  'alcool (?:70|90|95)(?: percent| degres?)?',
  'compresses? (?:a lalcool|alcoolisees?)',
]);

const COUNTERFEIT = pattern([
  'replicas?',
  'repliques?',
  'counterfeits?',
  'counterfeited',
  'knock ?offs?',
  'contrefacons?',
  'contrefaite?s?',
  'contrefaits',
  'fake (?:brand|branded|designer|iphone|rolex|gucci|louis vuitton)',
  'faux (?:iphone|rolex|gucci|louis vuitton)',
]);

const NEGATED_COUNTERFEIT = pattern(
  [
    '(?:not|no|never|isnt|is not|arent) (?:a |an |any )?(?:replicas?|counterfeits?|knock ?offs?)',
    '(?:pas|aucune?|jamais) (?:une? |de |des )?(?:repliques?|contrefacons?)',
    'counterfeit free',
  ],
  true
);

const TOBACCO = pattern([
  'tobacco',
  'tabacs?',
  'cigarettes?',
  'cigars?',
  'cigares?',
  'cigarillos?',
  'e ?cigs?',
  'e ?cigarettes?',
  'cigarettes? electroniques?',
  'vapes?',
  'vaping',
  'vapers?',
  'vapoteuses?',
  'vapotage',
  'vapoter',
  'e ?liquids?',
  'e ?liquides?',
  'shishas?',
  'chichas?',
  'hookahs?',
  'narguiles?',
  'narghiles?',
  'nicotine',
  'snus',
  'smoking pipes?',
  'pipes? a tabac',
  'marlboro',
]);

const WEAPONS = pattern([
  'weapons?',
  'firearms?',
  'ammunition',
  'ammo',
  'handguns?',
  'pistols?',
  'pistolets?',
  'shotguns?',
  'rifles?',
  'revolvers?',
  'explosives?',
  'explosifs?',
  'stun guns?',
  'tasers?',
  'brass knuckles',
  'switchblades?',
  'combat knives',
  'armes?(?: a feu| blanches?)?',
  'munitions?',
  'hand grenades?',
  'grenades? (?:a main|explosives?)',
  'fusils?(?: de chasse| dassaut)?',
  'carabines?',
]);

const SAFE_WEAPON_PHRASES = pattern(
  [
    'armes? spirituelles?',
    'spiritual weapons?',
    'armes? a colle',
    '(?:pistolets?|pistols?) (?:a colle|de peinture|a peinture|a eau|de massage|thermique|a air chaud)',
    '(?:water|toy|jouet) (?:pistols?|rifles?)',
    'toy weapons?(?: and gadgets?)?(?: accessories)?',
    'toy weapon and gadget accessories',
    'armes? (?:de )?jouets?',
  ],
  true
);

const DRUGS = pattern([
  'illicit drugs?',
  'illegal drugs?',
  'recreational drugs?',
  'narcotics?',
  'prescription (?:only )?(?:drugs?|medications?|medicines?|meds|pharmaceuticals?)',
  'rx (?:drugs?|medications?)',
  'controlled substances?',
  'drogues?',
  'stupefiants?',
  'narcotiques?',
  'medicaments? (?:sur|sous|avec) ordonnance',
  'medicaments? prescrits?',
  'medicaments? delivres? sur ordonnance',
  'cannabis',
  'marijuana',
  'marihuana',
  'cocaine',
  'heroin',
  'heroine (?:pure|powder|en poudre)',
  'methamphetamine',
  'methamphetamines?',
  'fentanyl',
  'mdma',
  'lsd',
  'tramadol',
  'oxycodone',
  'xanax',
  'viagra',
  'sildenafil',
  'tadalafil',
  'psilocybin',
  'magic mushrooms',
  'cbd',
  'thc',
]);

const ADULT = pattern([
  'adult (?:content|products?|toys?|entertainment|videos?|movies?|films?|novelties|novelty|magazines?|games?|stores?|shop)',
  'sex toys?',
  'sextoys?',
  'sex shops?',
  'sexual wellness',
  'sexual toys?',
  'erotic(?:a|s)?',
  'erotiques?',
  'porn(?:o|ography|ographic)?',
  'pornographiques?',
  'pornographie',
  'dildos?',
  'gode(?:s)? sexuels?',
  'godemichets?',
  'bdsm',
  '(?:contenu|contenus|films?|videos?|divertissement) (?:pour |x )?(?:adultes?|sexuels?)',
  '(?:articles?|produits?) (?:sexuels?|x)',
  'jouets? sexuels?',
  'articles? intimes? pour adultes',
]);

const CATEGORY_ONLY: Array<[MetaFeedExclusionReason, RegExp]> = [
  [
    'tobacco',
    pattern([
      'vapes?',
      'smoking accessories',
      'accessoires? (?:de |du )?fumeurs?',
    ]),
  ],
  [
    'weapons',
    /^(?:(?:collectible |hunting |airsoft |paintball |starter )?guns?(?: (?:parts|and accessories|parts and accessories|accessories|storage|maintenance|cases|holsters|racks|safes|coatings|and holsters|parts and accessories))*|airguns?|air guns?|gun (?:parts|storage|maintenance|cases|holsters|racks|safes|coatings|smithing)(?: .*)?|vehicle gun racks)$/,
  ],
  ['drugs', /^(?:drugs?|narcotic drugs?|prescription|prescription drugs?)$/],
  ['adult', /^(?:adult|adultes?|mature|xxx|18 plus|18)$/],
];

function clauses(value: string | null | undefined): string[] {
  return (value ?? '')
    .replace(/\b0[.,]0+(?=\s*%|\s|$)/g, '0')
    .split(/[.!?;\n\r|]+/)
    .map(normalize)
    .filter(Boolean);
}

const MEDICAL_ALCOHOL_GLOBAL = new RegExp(MEDICAL_ALCOHOL.source, 'g');

function withoutSafeAlcohol(text: string): string {
  return strip(strip(text, MEDICAL_ALCOHOL_GLOBAL), SAFE_ALCOHOL_PHRASES);
}

const ZERO_PERCENT_DRINK = pattern([
  '(?:beer|wine|biere|vin|heineken|lager|champagne) 0 percent',
  '0 percent (?:beer|wine|biere|vin|lager|champagne)',
  'heineken 0',
]);

function declaresNonAlcoholic(text: string): boolean {
  return has(text, NON_ALCOHOLIC_DECLARATION) || has(text, ZERO_PERCENT_DRINK);
}

function isNonAlcoholicTitle(title: string): boolean {
  return (
    declaresNonAlcoholic(title) &&
    !has(
      title,
      pattern([
        'contains alcohol',
        'contient de lalcool',
        'with alcohol',
        'avec alcool',
      ])
    )
  );
}

const STANDALONE_ACCESSORY = pattern([
  'corkscrews?',
  'tire bouchons?',
  'bottle openers?',
  'ouvre bouteilles?',
]);

/** True when the title names an allowed accessory or lookalike and nothing alcoholic remains. */
function isAllowedAlcoholLookalikeTitle(title: string): boolean {
  if (!title) return false;
  if (isNonAlcoholicTitle(title)) return true;
  if (
    has(title, STANDALONE_ACCESSORY) &&
    !has(withoutSafeAlcohol(title), ALCOHOL)
  )
    return true;
  const remaining = withoutSafeAlcohol(title);
  return (
    remaining !== title &&
    !has(remaining, ALCOHOL) &&
    !has(title, MEDICAL_ALCOHOL)
  );
}

function categorySegments(value: string | null | undefined): string[] {
  return (
    (value ?? '')
      .split('>')
      .map(normalize)
      .filter(Boolean)
      // Google's broad root includes ordinary food and soft drinks.
      .filter(
        (s) =>
          s !== 'food beverages tobacco' &&
          s !== 'aliments boissons et tabac' &&
          s !== 'alimentation boissons et tabac' &&
          s !== 'nourriture boissons et tabac'
      )
  );
}

const FRAGRANCE = pattern([
  'perfumes?',
  'parfums?',
  'colognes?',
  'eau de toilette',
  'eau de parfum',
  'eau de cologne',
  'body mists?',
  'scented candles?',
  'bougies? parfumees?',
]);

// Food descriptions often suggest a drink pairing without selling that drink.
const PAIRING_SUGGESTION =
  /^(?:(?:it |this |these )?(?:pairs? (?:well |perfectly |beautifully )?with|goes well with)|(?:ideal|perfect|great) (?:to serve )?with (?:a |an )?(?:glass of )?(?:red |white )?(?:wine|beer|champagne)|se marie (?:bien |parfaitement )?avec|a accompagner (?:de|avec|dun|dune)|saccorde (?:bien |parfaitement )?avec) /;

const STAIN_PHRASES = pattern(
  [
    'taches? (?:de |du |d )?(?:cafe|vin|tabac|the|rouge|nicotine)(?: (?:et )?(?:de |du )?(?:cafe|vin|tabac|the|rouge|nicotine))*',
    '(?:coffee|wine|tobacco|tea|nicotine|red)(?: (?:and )?(?:coffee|wine|tobacco|tea|nicotine|red))* stains?',
    'stains? (?:from |of )(?:coffee|wine|tobacco|tea|nicotine|red)(?: (?:and )?(?:coffee|wine|tobacco|tea|nicotine|red))*',
  ],
  true
);

function otherRestriction(
  text: string,
  options: { description?: boolean; fragrance?: boolean } = {}
): MetaFeedExclusionReason | null {
  const cleaned = strip(text, STAIN_PHRASES);
  if (!options.fragrance && has(cleaned, TOBACCO)) return 'tobacco';
  text = cleaned;
  if (has(strip(text, SAFE_WEAPON_PHRASES), WEAPONS)) return 'weapons';
  if (has(text, DRUGS)) return 'drugs';
  if (has(text, ADULT)) return 'adult';
  // Cleaning instructions may mention rubbing alcohol; only the product itself counts.
  if (!options.description && has(text, MEDICAL_ALCOHOL))
    return 'medical_alcohol';
  return null;
}

/**
 * Meta Commerce / Advertising policy exclusions for the platform catalog feed.
 * Pure in-memory check over fields already loaded by the feed query.
 */
export function metaFeedExclusionReason(
  item: FeedInventoryRow['item']
): MetaFeedExclusionReason | null {
  if (!item) return null;
  const title = normalize(item.name);
  const description = clauses(item.description);
  const brand = normalize(item.brand?.name);
  const tags = (item.item_tags ?? [])
    .map((t) => normalize(t?.tag?.name))
    .filter(Boolean);
  const sub = item.item_sub_category;
  const categories = [
    sub?.item_category?.name,
    sub?.name,
    sub?.google_product_category_row?.name_en,
    sub?.google_product_category_row?.name_fr,
    sub?.fb_product_category_row?.name_en,
    sub?.fb_product_category_row?.name_fr,
    typeof sub?.google_product_category === 'string' &&
    !/^\d+$/.test(sub.google_product_category)
      ? sub.google_product_category
      : null,
  ].flatMap(categorySegments);

  const listing = [title, ...description, brand, ...tags].filter(Boolean);
  if (
    listing.some((text) => has(strip(text, NEGATED_COUNTERFEIT), COUNTERFEIT))
  ) {
    return 'counterfeit';
  }
  if (categories.some((text) => has(text, COUNTERFEIT))) return 'counterfeit';

  for (const category of categories) {
    const other = otherRestriction(category);
    if (other) return other;
    for (const [reason, re] of CATEGORY_ONLY) {
      if (has(category, re)) return reason;
    }
  }
  const fragrance =
    has(title, FRAGRANCE) ||
    categories.some((c) => has(c, FRAGRANCE)) ||
    has(description[0] ?? '', FRAGRANCE);
  for (const text of [title, brand, ...tags].filter(Boolean)) {
    const other = otherRestriction(text, {
      fragrance: fragrance && text !== title,
    });
    if (other) return other;
  }
  for (const text of description) {
    const other = otherRestriction(text, { description: true, fragrance });
    if (other) return other;
  }

  // Some sellers only state "sans alcool" / "non-alcoholic" in the opening description.
  const firstDescription = description[0] ?? '';
  const describedNonAlcoholic =
    declaresNonAlcoholic(firstDescription) &&
    !has(
      firstDescription,
      pattern([
        'also available',
        'available as',
        'also includes',
        'includes',
        'egalement disponible',
        'aussi disponible',
        'comprend',
        'inclut',
      ])
    ) &&
    !description.some((d) =>
      has(
        d,
        pattern([
          'contains alcohol',
          'contient de lalcool',
          'with alcohol',
          'avec alcool',
        ])
      )
    );
  const containsAlcohol = pattern([
    'contains alcohol',
    'contient de lalcool',
    'with alcohol',
    'avec alcool',
  ]);
  // A bundle such as "Non-alcoholic beer and vodka" still contains alcohol.
  const titleParts = (item.name ?? '')
    .split(/\s*(?:&|\+|,|\band\b|\bet\b|\bwith\b|\bavec\b)\s*/i)
    .map(normalize)
    .filter(Boolean);
  const mixedBundle =
    titleParts.length > 1 &&
    titleParts.some(
      (part) =>
        !isAllowedAlcoholLookalikeTitle(part) &&
        has(withoutSafeAlcohol(part), ALCOHOL)
    ) &&
    titleParts.some((part) => isAllowedAlcoholLookalikeTitle(part));
  const allowedLookalike =
    (isAllowedAlcoholLookalikeTitle(title) || describedNonAlcoholic) &&
    !mixedBundle &&
    !has(title, containsAlcohol);
  if (!allowedLookalike) {
    if (
      item.stripe_tax_code_id &&
      ALCOHOL_STRIPE_TAX_CODES.includes(item.stripe_tax_code_id.trim())
    ) {
      return 'alcohol';
    }
    if (
      categories.some(
        (c) => c === 'spirits' || c === 'spirit' || c === 'liquor and spirits'
      )
    ) {
      return 'alcohol';
    }
    const alcoholTexts = [
      ...categories,
      title,
      brand,
      ...(fragrance
        ? []
        : [...description.filter((d) => !PAIRING_SUGGESTION.test(d)), ...tags]),
    ].filter(Boolean);
    for (const text of alcoholTexts) {
      if (has(withoutSafeAlcohol(strip(text, STAIN_PHRASES)), ALCOHOL))
        return 'alcohol';
    }
  }
  return null;
}
