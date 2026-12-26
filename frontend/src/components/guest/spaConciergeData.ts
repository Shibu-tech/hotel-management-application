export interface SpaTreatment {
  id: string;
  name: string;
  category: 'Essential Spa' | 'Exotic & Luxury Experiences' | 'Wellness';
  duration: string;
  durationMins: number;
  price: number;
  couplePrice: number;
  supportsCouple: boolean;
  desc: string;
  image: string;
  isAvailable: boolean;
}

export interface ConciergeService {
  id: string;
  name: string;
  category:
    | 'Travel & Transport'
    | 'Reservations'
    | 'Explore & Experiences'
    | 'Personal Assistance'
    | 'Business Assistance';
  desc: string;
  pricingLabel: string;
  estimatedPrice: number;
  isComplimentary: boolean;
  image: string;
  requiresFlight?: boolean;
  requiresDestination?: boolean;
  requiresGuests?: boolean;
  requiresVehicle?: boolean;
  requiresOccasion?: boolean;
  isAvailable: boolean;
}

export interface RecreationActivity {
  id: string;
  name: string;
  category:
    | 'Fitness & Sports'
    | 'Indoor Entertainment'
    | 'Outdoor Activities'
    | 'Leisure & Experiences';
  duration?: string;
  price: number;
  isComplimentary: boolean;
  isOpenAccess: boolean; // Gym & Pool: provides facility info, hours, access rules instead of rigid booking
  operatingHours?: string;
  location: string;
  ageRestriction?: string;
  desc: string;
  rules?: string[];
  image: string;
  isAvailable: boolean;
}

/* ---------------- 1. SPA & WELLNESS TREATMENTS ---------------- */
export const SPA_TREATMENTS: SpaTreatment[] = [
  // A. Essential Spa
  {
    id: 'spa-es-1',
    name: 'Classic Swedish Relaxation Massage',
    category: 'Essential Spa',
    duration: '60 min',
    durationMins: 60,
    price: 2800,
    couplePrice: 5200,
    supportsCouple: true,
    desc: 'Gentle rhythmic gliding strokes with organic cold-pressed jojoba oil to ease daily fatigue and boost circulation.',
    image: 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-es-2',
    name: 'Aromatherapy Harmonizing Massage',
    category: 'Essential Spa',
    duration: '60 min',
    durationMins: 60,
    price: 3200,
    couplePrice: 5800,
    supportsCouple: true,
    desc: 'Custom-blended pure botanical essential oils (French Lavender, Sweet Orange & Bergamot) restoring inner equilibrium.',
    image: 'https://images.unsplash.com/photo-1600334129128-685c5582fd35?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-es-3',
    name: 'Deep Tissue Muscle Recovery',
    category: 'Essential Spa',
    duration: '60 min',
    durationMins: 60,
    price: 3400,
    couplePrice: 6200,
    supportsCouple: true,
    desc: 'Firm, targeted neuromuscular acupressure and warm compresses targeting deep knots and postural tension.',
    image: 'https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-es-4',
    name: 'Head, Neck & Shoulder De-Stressor',
    category: 'Essential Spa',
    duration: '45 min',
    durationMins: 45,
    price: 1800,
    couplePrice: 3400,
    supportsCouple: true,
    desc: 'Focused acupressure on scalp, neck vertebrae and shoulder blades with cooling peppermint balm.',
    image: 'https://images.unsplash.com/photo-1515377905703-c4788e51af15?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-es-5',
    name: 'Revitalizing Foot Reflexology',
    category: 'Essential Spa',
    duration: '45 min',
    durationMins: 45,
    price: 1600,
    couplePrice: 3000,
    supportsCouple: true,
    desc: 'Therapeutic foot soak with Epsom salts followed by zone acupressure to stimulate vital organ meridians.',
    image: 'https://images.unsplash.com/photo-1519824145371-296894a0dc91?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-es-6',
    name: 'Himalayan Pink Rock Salt Body Scrub',
    category: 'Essential Spa',
    duration: '45 min',
    durationMins: 45,
    price: 2200,
    couplePrice: 4000,
    supportsCouple: true,
    desc: 'Exfoliating mineral crystal scrub infused with sweet almond oil and rosemary, revealing soft, radiant skin.',
    image: 'https://images.unsplash.com/photo-1507652313519-d4e9174996dd?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-es-7',
    name: 'Hydra-Marine Radiance Facial',
    category: 'Essential Spa',
    duration: '60 min',
    durationMins: 60,
    price: 2900,
    couplePrice: 5400,
    supportsCouple: true,
    desc: 'Botanical deep cleanse, hyaluronic ultrasound infusion, and marine collagen mask restoring moisture balance.',
    image: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-es-8',
    name: 'Thermal Steam, Cedar Sauna & Jacuzzi',
    category: 'Essential Spa',
    duration: '45 min',
    durationMins: 45,
    price: 950,
    couplePrice: 1700,
    supportsCouple: true,
    desc: 'Eucalyptus steam room, Finnish dry cedar sauna, and hydrotherapy thermal jacuzzi session.',
    image: 'https://images.unsplash.com/photo-1584132967334-10e028bd69f7?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },

  // B. Exotic & Luxury Experiences
  {
    id: 'spa-ex-1',
    name: 'Volcanic Basalt Hot Stone Therapy',
    category: 'Exotic & Luxury Experiences',
    duration: '90 min',
    durationMins: 90,
    price: 4200,
    couplePrice: 7800,
    supportsCouple: true,
    desc: 'Heated river stones placed along chakra energy centers combined with warm herbal oil body massage.',
    image: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-ex-2',
    name: 'Authentic Balinese Floral Ritual',
    category: 'Exotic & Luxury Experiences',
    duration: '75 min',
    durationMins: 75,
    price: 3600,
    couplePrice: 6800,
    supportsCouple: true,
    desc: 'Indonesian skin rolling, gentle palm pressure, and aromatic frangipani balm promoting serenity.',
    image: 'https://images.unsplash.com/photo-1596178065887-1198b6148b2b?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-ex-3',
    name: 'Traditional Royal Thai Herbal Massage',
    category: 'Exotic & Luxury Experiences',
    duration: '90 min',
    durationMins: 90,
    price: 3800,
    couplePrice: 7200,
    supportsCouple: true,
    desc: 'Passive yoga stretches, rhythmic Sen energy line pressure, and warm herbal compress poultices (loose attire provided).',
    image: 'https://images.unsplash.com/photo-1512290900672-1f5be6e25586?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-ex-4',
    name: 'Ayurvedic Abhyanga & Shirodhara',
    category: 'Exotic & Luxury Experiences',
    duration: '90 min',
    durationMins: 90,
    price: 4800,
    couplePrice: 8900,
    supportsCouple: true,
    desc: 'Two-hand warm dosha oil massage followed by continuous rhythmic stream of medicinal herb oil on the third eye.',
    image: 'https://images.unsplash.com/photo-1616394584738-fc6e612e71b9?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-ex-5',
    name: '24K Pure Gold Cellular Facial',
    category: 'Exotic & Luxury Experiences',
    duration: '75 min',
    durationMins: 75,
    price: 5500,
    couplePrice: 9900,
    supportsCouple: true,
    desc: 'Prestige anti-aging therapy with 24-karat gold leaf sheets, micro-current lifting, and caviar collagen serum.',
    image: 'https://images.unsplash.com/photo-1512290903048-791e8f81711d?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-ex-6',
    name: 'The Grand Azure Couples Romance Journey',
    category: 'Exotic & Luxury Experiences',
    duration: '120 min',
    durationMins: 120,
    price: 8500,
    couplePrice: 8500,
    supportsCouple: true,
    desc: 'Private VIP Spa Pavilion, dual side-by-side aromatherapy massage, rose petal milk bath, and vintage champagne flutes.',
    image: 'https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },

  // C. Wellness
  {
    id: 'spa-wl-1',
    name: 'Morning Beachfront Hatha Yoga',
    category: 'Wellness',
    duration: '60 min',
    durationMins: 60,
    price: 1200,
    couplePrice: 2200,
    supportsCouple: true,
    desc: 'Gentle sunrise asanas, pranayama breathing, and restorative stretches conducted in our sea-facing open pavilion.',
    image: 'https://images.unsplash.com/photo-1545205597-3d9d02c29597?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-wl-2',
    name: 'Sound Bath & Mindfulness Meditation',
    category: 'Wellness',
    duration: '45 min',
    durationMins: 45,
    price: 1400,
    couplePrice: 2600,
    supportsCouple: true,
    desc: 'Acoustic healing session with Tibetan singing bowls and guided visualization to dissolve mental fatigue.',
    image: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-wl-3',
    name: 'Pranayama Breathwork & Stress Detox',
    category: 'Wellness',
    duration: '45 min',
    durationMins: 45,
    price: 1100,
    couplePrice: 2000,
    supportsCouple: true,
    desc: 'Ancient yogic breath control techniques promoting lung capacity and parasympathetic calming.',
    image: 'https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'spa-wl-4',
    name: 'Personal Holistic Wellness Consultation',
    category: 'Wellness',
    duration: '60 min',
    durationMins: 60,
    price: 2500,
    couplePrice: 4500,
    supportsCouple: true,
    desc: 'One-on-one session with our master wellness director: posture check, Ayurvedic body typing, and custom routine.',
    image: 'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
];

/* ---------------- 2. CONCIERGE SERVICES ---------------- */
export const CONCIERGE_SERVICES: ConciergeService[] = [
  // A. Travel & Transport
  {
    id: 'cc-tt-1',
    name: 'Airport Chauffeur Pickup & Drop',
    category: 'Travel & Transport',
    desc: 'Flight-tracked luxury transfer in Mercedes E-Class or BMW 7 with professional chauffeur and baggage escort.',
    pricingLabel: 'From ₹2,400',
    estimatedPrice: 2400,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?auto=format&fit=crop&w=600&q=80',
    requiresFlight: true,
    requiresDestination: true,
    requiresGuests: true,
    requiresVehicle: true,
    isAvailable: true,
  },
  {
    id: 'cc-tt-2',
    name: 'Railway Station VIP Transfer',
    category: 'Travel & Transport',
    desc: 'Comfortable executive sedan transfer with platform luggage greeting service.',
    pricingLabel: '₹1,500',
    estimatedPrice: 1500,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1474487548417-781cb71495f3?auto=format&fit=crop&w=600&q=80',
    requiresDestination: true,
    requiresGuests: true,
    isAvailable: true,
  },
  {
    id: 'cc-tt-3',
    name: 'On-Demand City Taxi & Cab Dispatch',
    category: 'Travel & Transport',
    desc: 'Hotel-verified metered taxi or premium city cab called directly to the main portico.',
    pricingLabel: 'Metered Fare / Pay Driver',
    estimatedPrice: 0,
    isComplimentary: true,
    image: 'https://images.unsplash.com/photo-1519641471654-76ce0107ad1b?auto=format&fit=crop&w=600&q=80',
    requiresDestination: true,
    requiresGuests: true,
    isAvailable: true,
  },
  {
    id: 'cc-tt-4',
    name: 'Private Chauffeur Car Hire (Half / Full Day)',
    category: 'Travel & Transport',
    desc: 'Dedicated luxury vehicle with experienced bilingual chauffeur at your service for city shopping and meetings.',
    pricingLabel: 'From ₹4,500 / 4 hrs',
    estimatedPrice: 4500,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1502877338535-766e1452684a?auto=format&fit=crop&w=600&q=80',
    requiresVehicle: true,
    requiresGuests: true,
    isAvailable: true,
  },

  // B. Reservations
  {
    id: 'cc-rs-1',
    name: 'Fine Dining Table Reservation',
    category: 'Reservations',
    desc: 'Priority table bookings at the city’s most sought-after restaurants, rooftop lounges, and chef tasting rooms.',
    pricingLabel: 'Complimentary Service',
    estimatedPrice: 0,
    isComplimentary: true,
    image: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=600&q=80',
    requiresDestination: true,
    requiresGuests: true,
    isAvailable: true,
  },
  {
    id: 'cc-rs-2',
    name: 'Private Beachside Candlelight Dinner',
    category: 'Reservations',
    desc: 'Secluded seaside table setting with floral canopy, personal butler, and custom 5-course degustation menu.',
    pricingLabel: '₹6,500 per couple',
    estimatedPrice: 6500,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?auto=format&fit=crop&w=600&q=80',
    requiresOccasion: true,
    isAvailable: true,
  },
  {
    id: 'cc-rs-3',
    name: 'Theatre, Concert & Cultural Event Tickets',
    category: 'Reservations',
    desc: 'Secured VIP admission and private box seats to premier musical, cultural, and theatre performances.',
    pricingLabel: 'Quoted on Booking',
    estimatedPrice: 0,
    isComplimentary: true,
    image: 'https://images.unsplash.com/photo-1469488865564-c2de10f69f96?auto=format&fit=crop&w=600&q=80',
    requiresDestination: true,
    requiresGuests: true,
    isAvailable: true,
  },

  // C. Explore & Experiences
  {
    id: 'cc-ex-1',
    name: 'Historic City Heritage & Palace Tour',
    category: 'Explore & Experiences',
    desc: 'Curated 4-hour exploration of architectural landmarks and royal museums with licensed historian guide.',
    pricingLabel: '₹3,200 per group',
    estimatedPrice: 3200,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1524492412937-b28074a5d7da?auto=format&fit=crop&w=600&q=80',
    requiresGuests: true,
    isAvailable: true,
  },
  {
    id: 'cc-ex-2',
    name: 'Artisan Textile & Silk Bazaar Trail',
    category: 'Explore & Experiences',
    desc: 'Insider walking excursion through traditional silk weaver ateliers, gemstone jewellers, and spice alleys.',
    pricingLabel: '₹1,800 per person',
    estimatedPrice: 1800,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1596178065887-1198b6148b2b?auto=format&fit=crop&w=600&q=80',
    requiresGuests: true,
    isAvailable: true,
  },
  {
    id: 'cc-ex-3',
    name: 'Sunset Luxury Catamaran Cruise',
    category: 'Explore & Experiences',
    desc: 'Two-hour coastal sailing experience with canapes, champagne bar, and skyline golden hour vistas.',
    pricingLabel: '₹4,800 per person',
    estimatedPrice: 4800,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=600&q=80',
    requiresGuests: true,
    isAvailable: true,
  },

  // D. Personal Assistance
  {
    id: 'cc-pa-1',
    name: 'Luggage & Bell Valet Assistance',
    category: 'Personal Assistance',
    desc: 'Uniformed bellhop escort to transfer your bags between suite and lobby upon arrival or departure.',
    pricingLabel: 'Complimentary Service',
    estimatedPrice: 0,
    isComplimentary: true,
    image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'cc-pa-2',
    name: 'VIP Scheduled Wake-Up Call',
    category: 'Personal Assistance',
    desc: 'Guaranteed personal telephone call from Front Desk at your requested minute with optional morning tea or espresso.',
    pricingLabel: 'Complimentary Service',
    estimatedPrice: 0,
    isComplimentary: true,
    image: 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'cc-pa-3',
    name: 'Special Celebration Arrangement',
    category: 'Personal Assistance',
    desc: 'Surprise in-room birthday or anniversary setup: artisanal cake, balloon decor, flower arrangement & greeting.',
    pricingLabel: 'From ₹1,800',
    estimatedPrice: 1800,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=600&q=80',
    requiresOccasion: true,
    isAvailable: true,
  },
  {
    id: 'cc-pa-4',
    name: 'Fresh Exotic Floral Bouquet Delivery',
    category: 'Personal Assistance',
    desc: 'Hand-tied arrangement of Dutch tulips, Ecuadorian roses, or Oriental lilies delivered to your suite.',
    pricingLabel: '₹1,500',
    estimatedPrice: 1500,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1561181286-d3fee7d55364?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },

  // E. Business Assistance
  {
    id: 'cc-ba-1',
    name: 'Executive Boardroom Reservation',
    category: 'Business Assistance',
    desc: 'Soundproof conference boardroom with 4K video conferencing, Polycom audio, and Nespresso station.',
    pricingLabel: '₹2,500 / hr',
    estimatedPrice: 2500,
    isComplimentary: false,
    image: 'https://images.unsplash.com/photo-1517502884422-41eaead166d4?auto=format&fit=crop&w=600&q=80',
    requiresGuests: true,
    isAvailable: true,
  },
  {
    id: 'cc-ba-2',
    name: 'Document Printing, Scanning & Binding',
    category: 'Business Assistance',
    desc: 'High-speed laser printing of boarding passes, contracts, and presentation decks with spiral binding.',
    pricingLabel: 'Complimentary for guests',
    estimatedPrice: 0,
    isComplimentary: true,
    image: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
];

/* ---------------- 3. RECREATION ACTIVITIES ---------------- */
export const RECREATION_ACTIVITIES: RecreationActivity[] = [
  // A. Fitness & Sports
  {
    id: 'rec-fs-1',
    name: 'Technogym Olympic Fitness Center',
    category: 'Fitness & Sports',
    price: 0,
    isComplimentary: true,
    isOpenAccess: true,
    operatingHours: '06:00 AM – 10:30 PM daily',
    location: 'Wellness Wing, Level 2',
    ageRestriction: 'Ages 16+ only',
    desc: 'Full suite of state-of-the-art cardiovascular machines, Olympic free weights, Smith machines, and hydration station.',
    rules: [
      'Athletic footwear and workout attire required at all times.',
      'Complimentary chilled eucalyptus towels and water available.',
      'Personal locker codes provided at reception desk.',
    ],
    image: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-fs-2',
    name: 'Heated Horizon Infinity Swimming Pool',
    category: 'Fitness & Sports',
    price: 0,
    isComplimentary: true,
    isOpenAccess: true,
    operatingHours: '07:00 AM – 09:00 PM daily',
    location: 'Central Lagoon Courtyard',
    ageRestriction: 'Children under 12 require adult guardian supervision',
    desc: 'Temperature-controlled outdoor ozone infinity pool with shallow children’s wading section and poolside cocktail service.',
    rules: [
      'Shower required before entering pool water.',
      'No glassware permitted around the pool deck.',
      'Complimentary sun loungers, cabanas, and towel station available on first-come basis.',
    ],
    image: 'https://images.unsplash.com/photo-1576013551627-0cc20b96c2a7?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-fs-3',
    name: 'Championship Tennis Court Reservation',
    category: 'Fitness & Sports',
    duration: '60 min',
    price: 600,
    isComplimentary: false,
    isOpenAccess: false,
    operatingHours: '06:30 AM – 09:30 PM',
    location: 'Outdoor Sports Pavilion',
    ageRestriction: 'All ages welcome (Equipment provided)',
    desc: 'Plexipave hard court with tournament floodlighting, Wilson racquets, fresh tennis balls, and scorekeeping bench.',
    rules: ['Non-marking athletic court shoes strictly required.'],
    image: 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-fs-4',
    name: 'Indoor Air-Conditioned Badminton Court',
    category: 'Fitness & Sports',
    duration: '60 min',
    price: 500,
    isComplimentary: false,
    isOpenAccess: false,
    operatingHours: '07:00 AM – 10:00 PM',
    location: 'Indoor Recreation Complex',
    ageRestriction: 'All ages welcome',
    desc: 'Yonex certified synthetic flooring with high-bay LED illumination, graphite racquets, and shuttlecocks included.',
    rules: ['Non-marking shoes mandatory.'],
    image: 'https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-fs-5',
    name: 'Heritage Cruiser Bicycle Hire',
    category: 'Fitness & Sports',
    duration: 'Up to 3 hours',
    price: 0,
    isComplimentary: true,
    isOpenAccess: false,
    operatingHours: '06:30 AM – 06:30 PM',
    location: 'Front Portico Concierge Desk',
    ageRestriction: 'Helmets mandatory for all riders',
    desc: 'Vintage Dutch-style cruiser bikes with wicker baskets, bottle holders, combination locks, and helmets.',
    rules: ['Bicycles must be returned before dusk (06:30 PM).'],
    image: 'https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },

  // B. Indoor Entertainment
  {
    id: 'rec-ie-1',
    name: 'The Cue Room (English Billiards & Pool)',
    category: 'Indoor Entertainment',
    duration: '60 min',
    price: 0,
    isComplimentary: true,
    isOpenAccess: false,
    operatingHours: '10:00 AM – 11:30 PM',
    location: 'Clubhouse, Ground Floor',
    ageRestriction: 'Ages 14+ or accompanied by an adult',
    desc: 'Full-size slate English billiard table and 9-ball American pool table with ash cues, Aramith balls, and lounge bar seating.',
    rules: ['Drinks must be kept on side cocktail tables, not on table rails.'],
    image: 'https://images.unsplash.com/photo-1534158914592-062992fbe900?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-ie-2',
    name: 'Grandmaster Chess & Board Games Salon',
    category: 'Indoor Entertainment',
    duration: 'Open play',
    price: 0,
    isComplimentary: true,
    isOpenAccess: true,
    operatingHours: '08:00 AM – Midnight',
    location: 'Mezzanine Library Lounge',
    ageRestriction: 'All ages welcome',
    desc: 'Handcrafted Sheesham wood chess sets, Carrom boards, Scrabble, Catan, Ticket to Ride, and bespoke parlor games.',
    rules: ['Please return game pieces to their boxes after play.'],
    image: 'https://images.unsplash.com/photo-1529699211952-734e80c4d42b?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-ie-3',
    name: 'Next-Gen Gaming Pod (PlayStation 5 & 4K OLED)',
    category: 'Indoor Entertainment',
    duration: '60 min',
    price: 400,
    isComplimentary: false,
    isOpenAccess: false,
    operatingHours: '11:00 AM – 10:00 PM',
    location: 'Tech Hub, Level 1',
    ageRestriction: 'Ages 8+ welcome',
    desc: 'Private dual-seater pod equipped with PlayStation 5, DualSense haptic controllers, and library of latest racing, sports & adventure titles.',
    rules: ['Maximum 2 players per pod slot.'],
    image: 'https://images.unsplash.com/photo-1606813907291-d86efa9b94db?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },

  // C. Outdoor Activities
  {
    id: 'rec-oa-1',
    name: 'Guided Dawn Nature & Birdwatching Trail',
    category: 'Outdoor Activities',
    duration: '60 min',
    price: 0,
    isComplimentary: true,
    isOpenAccess: false,
    operatingHours: '06:45 AM daily',
    location: 'Departs from Main Garden Pavilion',
    ageRestriction: 'All fitness levels; comfortable walking shoes advised',
    desc: 'Morning expedition led by our resident naturalist spoting coastal egrets, kingfishers, and medicinal indigenous flora.',
    rules: ['Binoculars and field checklist provided.'],
    image: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-oa-2',
    name: 'Scenic Coastal Sunrise Cycling Excursion',
    category: 'Outdoor Activities',
    duration: '90 min',
    price: 450,
    isComplimentary: false,
    isOpenAccess: false,
    operatingHours: '06:15 AM (Tues, Thurs, Sat, Sun)',
    location: 'Departs from Sea Gate Portico',
    ageRestriction: 'Ages 12+ (Medium physical fitness)',
    desc: 'Paced 12km guided cycling ride along coastal cliffways with coconut water stop and seaside photography pauses.',
    rules: ['Helmets and safety escort vehicle accompany the group.'],
    image: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },

  // D. Leisure & Experiences
  {
    id: 'rec-le-1',
    name: 'Starlit Open-Air Cinema Under the Palms',
    category: 'Leisure & Experiences',
    duration: '120 min',
    price: 0,
    isComplimentary: true,
    isOpenAccess: true,
    operatingHours: '08:00 PM nightly',
    location: 'Palm Grove Amphitheater',
    ageRestriction: 'Family-friendly movie night',
    desc: 'Curated blockbuster classics projected on a 20-foot outdoor screen with plush beanbags, fleece blankets, and warm truffle popcorn.',
    rules: ['Seating available on first-come basis; arrive 10 minutes early.'],
    image: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-le-2',
    name: 'Culinary Masterclass with Executive Chef',
    category: 'Leisure & Experiences',
    duration: '90 min',
    price: 1800,
    isComplimentary: false,
    isOpenAccess: false,
    operatingHours: '11:30 AM (Daily, limit 8 guests)',
    location: 'Azure Show Kitchen Atelier',
    ageRestriction: 'Ages 14+ welcome',
    desc: 'Hands-on interactive cooking session mastering authentic regional curries and artisan breads, followed by a communal wine tasting lunch.',
    rules: ['Aprons, chef hats, recipes and ingredients provided.'],
    image: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-le-3',
    name: 'Artisanal Terracotta Pottery Workshop',
    category: 'Leisure & Experiences',
    duration: '60 min',
    price: 950,
    isComplimentary: false,
    isOpenAccess: false,
    operatingHours: '03:30 PM & 05:00 PM',
    location: 'Heritage Craft Courtyard',
    ageRestriction: 'Fun for adults & children ages 6+',
    desc: 'Master the potter’s electric wheel with our resident master artisan. Shape, texture, and kiln-fire your very own souvenir bowl or vase.',
    rules: ['All clay and glazing tools provided.'],
    image: 'https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
  {
    id: 'rec-le-4',
    name: 'The Little Adventurers Kids Club',
    category: 'Leisure & Experiences',
    duration: '2 to 4 hours',
    price: 0,
    isComplimentary: true,
    isOpenAccess: false,
    operatingHours: '09:30 AM – 06:00 PM daily',
    location: 'Kids Clubhouse & Sandcastle Cove',
    ageRestriction: 'Ages 4–11 (Certified child educators present)',
    desc: 'Supervised craft workshops, treasure hunts, sandcastle competitions, puppet theatre, and storytelling circle.',
    rules: ['Parents must complete check-in registration form at reception.'],
    image: 'https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?auto=format&fit=crop&w=600&q=80',
    isAvailable: true,
  },
];

export interface SpaTimeSlotOption {
  time: string;
  startTime: string;
  endTime: string;
  startMins: number;
  endMins: number;
}

export const SPA_OPERATING_START_MINS = 8 * 60 + 30; // 08:30 AM
export const SPA_OPERATING_END_MINS = 21 * 60; // 09:00 PM
export const SPA_SLOT_BUFFER_MINS = 20;

function formatMinutesAs12Hour(totalMins: number): string {
  const hour24 = Math.floor(totalMins / 60) % 24;
  const mins = totalMins % 60;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${String(hour12).padStart(2, '0')}:${String(mins).padStart(2, '0')} ${period}`;
}

/**
 * Divides Spa operating hours (08:30 AM - 09:00 PM) into service-duration
 * time slots separated by a fixed buffer gap (default 20 minutes).
 */
export function generateSpaTimeSlots(
  rawDurationMins?: number,
  gapMins: number = SPA_SLOT_BUFFER_MINS,
): SpaTimeSlotOption[] {
  const parsed = Number(rawDurationMins);
  const durationMins =
    Number.isFinite(parsed) && parsed > 0
      ? Math.max(15, Math.min(360, Math.round(parsed)))
      : 60;
  const safeGap =
    Number.isFinite(gapMins) && gapMins >= 0 ? Math.round(gapMins) : SPA_SLOT_BUFFER_MINS;
  const step = durationMins + safeGap;

  const slots: SpaTimeSlotOption[] = [];
  for (
    let start = SPA_OPERATING_START_MINS;
    start + durationMins <= SPA_OPERATING_END_MINS;
    start += step
  ) {
    const end = start + durationMins;
    const startTime = formatMinutesAs12Hour(start);
    const endTime = formatMinutesAs12Hour(end);
    slots.push({
      time: `${startTime} – ${endTime}`,
      startTime,
      endTime,
      startMins: start,
      endMins: end,
    });
  }
  return slots;
}

export const SPA_TIME_SLOTS = generateSpaTimeSlots(60);

