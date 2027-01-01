export interface TextSegment {
  text: string;
  italic: boolean;
}

// Multi-word English phrases first (longest first), then hyphenated BRS indicators,
// then unambiguous English single words that may appear in BPS BRS texts or commodity names.
const ITALIC_TERMS: string[] = [
  // BRS indicator phrases
  'month to month',
  'year to date',
  'year on year',
  'month-on-month',
  'year-on-year',
  'year-to-date',
  'month-to-month',
  'volatile food',
  'administered price',
  'administered prices',
  'core inflation',
  'general index',
  // Common English multi-word commodity / retail phrases
  'rice cooker',
  'magic com',
  'spring bed',
  'sofa bed',
  'air conditioner',
  'water heater',
  'vacuum cleaner',
  'hair dryer',
  'body lotion',
  'hand body lotion',
  'hand body',
  'body wash',
  'hand sanitizer',
  'sun block',
  'sun screen',
  'face wash',
  'facial foam',
  'lip gloss',
  'lip stick',
  'eye liner',
  'eye shadow',
  'skin care',
  'dry clean',
  'drive thru',
  'fast food',
  'ice cream',
  'soft drink',
  'energy drink',
  'spare part',
  'full cream',
  'corned beef',
  'frozen food',
  'fried chicken',
  'hot dog',
  'french fries',
  'milk shake',
  'green tea',
  'black tea',
  'thai tea',
  'cold brew',
  'coffee shop',
  'food court',
  'car wash',
  'tune up',
  'baby oil',
  'baby powder',
  'baby wipes',
  'cotton bud',
  'non food',
  'non profit',
  // Hyphenated BRS indicators & English compounds
  'm-to-m',
  'y-to-d',
  'y-on-y',
  'q-to-q',
  'c-to-c',
  'e-wallet',
  'e-commerce',
  'e-mail',
  'wi-fi',
  't-shirt',
  'check-up',
  'check-in',
  'check-out',
  'top-up',
  'non-food',
  'part-time',
  'full-time',
  'self-service',
  // Single English words (unambiguous in Indonesian BRS context)
  'headline',
  'instant',
  'online',
  'offline',
  'handphone',
  'smartphone',
  'laptop',
  'notebook',
  'printer',
  'scanner',
  'modem',
  'router',
  'powerbank',
  'earphone',
  'headset',
  'smartwatch',
  'charger',
  'speaker',
  'bluetooth',
  'wifi',
  'voucher',
  'shampoo',
  'conditioner',
  'deodorant',
  'perfume',
  'moisturizer',
  'cleanser',
  'scrub',
  'lotion',
  'pomade',
  'lipstick',
  'eyeliner',
  'mascara',
  'foundation',
  'powder',
  'cushion',
  'freezer',
  'dispenser',
  'blender',
  'mixer',
  'juicer',
  'microwave',
  'toaster',
  'nugget',
  'spaghetti',
  'macaroni',
  'hamburger',
  'burger',
  'pizza',
  'sandwich',
  'cookies',
  'snack',
  'cake',
  'brownies',
  'cupcake',
  'donut',
  'waffle',
  'steak',
  'seafood',
  'topping',
  'cheese',
  'butter',
  'mayonnaise',
  'yogurt',
  'yoghurt',
  'cappuccino',
  'espresso',
  'latte',
  'laundry',
  'fitness',
  'gym',
  'streaming',
  'gaming',
  'software',
  'hardware',
  'service',
  'delivery',
  'express',
  'premium',
  'petrol',
  'diesel',
  'rental',
  'parking',
  'ticket',
  'resort',
  'cottage',
  'homestay',
  'playground',
  'waterpark',
  'outbound',
  'travel',
  'cashback',
  'discount',
  'sweater',
  'hoodie',
  'jacket',
  'jeans',
  'cardigan',
  'blazer',
  'blouse',
  'legging',
  'jogger',
  'sneakers',
  'loafers',
  'wedges',
  'flatshoes',
  'slingbag',
  'totebag',
  'backpack',
  'wallet',
  'scarf',
  'bedcover',
  'bedsheet',
  'curtain',
  'carpet',
  'wallpaper',
  'tissue',
  'spray',
  'refill',
  'original',
  'family',
  'cream',
  'frozen',
  'roasted',
  'crispy',
  'spicy',
  'nonfood',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ITALIC_REGEX = new RegExp(
  `(?<![A-Za-z0-9])(${ITALIC_TERMS.map(escapeRegex).join('|')})(?![A-Za-z0-9])`,
  'gi'
);

export function splitItalicSegments(text: string): TextSegment[] {
  if (!text) return [];
  const segments: TextSegment[] = [];
  let lastIndex = 0;
  ITALIC_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ITALIC_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), italic: false });
    }
    segments.push({ text: match[0], italic: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), italic: false });
  }
  return segments;
}

function escapeHtmlBasic(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeAndItalicizeHtml(text: string): string {
  return splitItalicSegments(text)
    .map((seg) =>
      seg.italic ? `<i>${escapeHtmlBasic(seg.text)}</i>` : escapeHtmlBasic(seg.text)
    )
    .join('');
}
