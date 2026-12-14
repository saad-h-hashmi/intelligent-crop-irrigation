// Urdu names for the crop data that comes from the database (crops, growth stages, fertilizers, soils).
// The database keeps English names; the dashboard shows these when Urdu is selected.
// A name that is not listed here is shown as it is.

export const CROPS_UR = {
  Wheat: 'گندم',
  'Rice (Basmati)': 'چاول (باسمتی)',
  'Maize (Spring)': 'مکئی (بہاریہ)',
  Sugarcane: 'گنا',
}

export const STAGES_UR = {
  // wheat
  'Germination and emergence': 'اگاؤ',
  'Third leaf': 'تیسرا پتا',
  Tillering: 'شاخیں نکلنا',
  'Shooting (stem elongation)': 'تنے کی بڑھوتری',
  Heading: 'سٹے نکلنا',
  Flowering: 'پھول آنا',
  'Milk maturity': 'دانے میں دودھ',
  'Wax maturity': 'دانہ سخت ہونا',
  'Full maturity': 'مکمل پکائی',
  // rice
  'Initial (establishment)': 'ابتدائی (پودا جمنا)',
  'Development (tillering to panicle initiation)': 'بڑھوتری (شاخیں سے سٹہ بننے تک)',
  'Mid-season (booting, flowering, grain filling)': 'درمیانی مرحلہ (گوبھ، پھول، دانہ بھرنا)',
  'Late season (ripening)': 'آخری مرحلہ (پکائی)',
  // maize
  'Initial (emergence and early growth)': 'ابتدائی (اگاؤ اور شروع کی بڑھوتری)',
  'Development (vegetative growth)': 'بڑھوتری (پتے اور تنا)',
  'Mid-season (tasseling, silking, grain filling)': 'درمیانی مرحلہ (جھنڈا، ریشم، دانہ بھرنا)',
  'Late season (maturity)': 'آخری مرحلہ (پکائی)',
  // sugarcane
  'Germination and establishment': 'اگاؤ اور پودا جمنا',
  'Grand growth': 'تیز بڑھوتری',
  'Maturity and ripening': 'پکائی اور تیاری',
}

export const FERTILIZERS_UR = {
  'DAP (18-46-0)': 'ڈی اے پی (18-46-0)',
  'Urea (46% N)': 'یوریا (46% نائٹروجن)',
  'SOP (potassium sulphate, 0-0-50)': 'ایس او پی (پوٹاشیم سلفیٹ، 0-0-50)',
}

export const SOILS = {
  sandy: { en: 'Sandy', ur: 'ریتلی' },
  sandy_loam: { en: 'Sandy loam', ur: 'ریتلی میرا' },
  loam: { en: 'Loam', ur: 'میرا' },
  clay_loam: { en: 'Clay loam', ur: 'چکنی میرا' },
  clay: { en: 'Clay', ur: 'چکنی مٹی' },
}

export const FERTILITY = {
  low: { en: 'Low', ur: 'کم' },
  medium: { en: 'Medium', ur: 'درمیانی' },
  high: { en: 'High', ur: 'زیادہ' },
  any: { en: 'Any', ur: 'کوئی بھی' },
}

/** Which crop family a crop name belongs to (for icons and the 3D model). */
export function cropKind(name = '') {
  const n = name.toLowerCase()
  if (n.includes('rice')) return 'rice'
  if (n.includes('maize') || n.includes('corn')) return 'maize'
  if (n.includes('sugar')) return 'sugarcane'
  return 'wheat'
}
