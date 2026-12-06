import { Post, Car, CarEvent, User, Comment, Conversation, DirectMessage, Notification, Spot } from "@/types";

export const mockUsers: User[] = [
  {
    uid: "1",
    displayName: "Alex Rivera",
    email: "alex@example.com",
    photoURL: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex",
    bio: "JDM enthusiast | Track day addict | Building my dream garage one car at a time",
    location: "Los Angeles, CA",
    joinedAt: new Date("2024-01-15"),
    carsCount: 3,
    followersCount: 1243,
    followingCount: 567,
  },
  {
    uid: "2",
    displayName: "Sarah Chen",
    email: "sarah@example.com",
    photoURL: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah",
    bio: "German engineering appreciator | Weekend canyon carver",
    location: "San Francisco, CA",
    joinedAt: new Date("2024-03-20"),
    carsCount: 2,
    followersCount: 892,
    followingCount: 234,
  },
  {
    uid: "3",
    displayName: "Marcus Johnson",
    email: "marcus@example.com",
    photoURL: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus",
    bio: "American muscle all day | Restoring classics since '09",
    location: "Detroit, MI",
    joinedAt: new Date("2024-02-10"),
    carsCount: 5,
    followersCount: 2156,
    followingCount: 891,
  },
  {
    uid: "4",
    displayName: "Emma Takahashi",
    email: "emma@example.com",
    photoURL: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma",
    bio: "Rally co-driver | Subaru fanatic | Mud is a feature not a bug",
    location: "Portland, OR",
    joinedAt: new Date("2024-05-01"),
    carsCount: 2,
    followersCount: 678,
    followingCount: 445,
  },
  {
    uid: "5",
    displayName: "Diego Martinez",
    email: "diego@example.com",
    photoURL: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego",
    bio: "Lowrider culture | Hydraulics specialist | Cruising since day one",
    location: "Houston, TX",
    joinedAt: new Date("2024-04-12"),
    carsCount: 4,
    followersCount: 1567,
    followingCount: 723,
  },
];

export const mockCars: Car[] = [
  {
    id: "c1",
    ownerId: "1",
    ownerName: "Alex Rivera",
    ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex",
    make: "Toyota",
    model: "Supra MK4",
    year: 1994,
    color: "Renaissance Red",
    description:
      "My pride and joy. Fully built 2JZ-GTE pushing 650whp on E85. Single turbo conversion with a Precision 6766. This thing is an absolute monster on the street and the strip.",
    images: [
      "/demo/supra-mk4.jpg",
    ],
    specs: {
      engine: "2JZ-GTE Twin Turbo → Single Turbo",
      horsepower: 650,
      transmission: "6-Speed Manual (V160)",
      drivetrain: "RWD",
      mileage: 87000,
    },
    mods: [
      "Precision 6766 turbo",
      "1000cc injectors",
      "Haltech ECU",
      "BC coilovers",
      "Weld RTS wheels",
    ],
    likes: 342,
    createdAt: new Date("2024-06-15"),
  },
  {
    id: "c2",
    ownerId: "2",
    ownerName: "Sarah Chen",
    ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah",
    make: "BMW",
    model: "M3 (E46)",
    year: 2004,
    color: "Laguna Seca Blue",
    description:
      "Clean E46 M3 in the rare Laguna Seca Blue. Tastefully modified for canyon runs. The S54 engine is one of the best inline-6s ever made.",
    images: [
      "https://images.unsplash.com/photo-1617814076367-b759c7d7e738?w=800&q=80",
    ],
    specs: {
      engine: "S54 3.2L Inline-6",
      horsepower: 333,
      transmission: "6-Speed Manual",
      drivetrain: "RWD",
      mileage: 112000,
    },
    mods: [
      "KW V3 coilovers",
      "CSL carbon airbox",
      "Supersprint exhaust",
      "Apex ARC-8 wheels",
    ],
    likes: 287,
    createdAt: new Date("2024-07-20"),
  },
  {
    id: "c3",
    ownerId: "3",
    ownerName: "Marcus Johnson",
    ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus",
    make: "Ford",
    model: "Mustang GT500",
    year: 1967,
    color: "Wimbledon White with Guardsman Blue stripes",
    description:
      "Frame-off restoration completed in 2022. Numbers matching 428 Police Interceptor V8. This Eleanor-style build has been a 5-year labor of love.",
    images: [
      "/demo/mustang-eleanor.jpg",
    ],
    specs: {
      engine: "428 Police Interceptor V8",
      horsepower: 355,
      transmission: "4-Speed Manual (Toploader)",
      drivetrain: "RWD",
      mileage: 45000,
    },
    mods: [
      "Eleanor body kit",
      "MSD ignition",
      "Holley carburetor",
      "Flowmaster exhaust",
      "Wilwood disc brakes",
    ],
    likes: 521,
    createdAt: new Date("2024-05-01"),
  },
  {
    id: "c4",
    ownerId: "1",
    ownerName: "Alex Rivera",
    ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex",
    make: "Nissan",
    model: "Skyline GT-R (R34)",
    year: 2002,
    color: "Bayside Blue",
    description:
      "The holy grail of JDM. V-Spec II in Bayside Blue. Recently imported and registered. Mostly stock with some supporting mods. Keeping this one clean.",
    images: [
      "https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?w=800&q=80",
    ],
    specs: {
      engine: "RB26DETT Twin Turbo",
      horsepower: 330,
      transmission: "6-Speed Manual (Getrag)",
      drivetrain: "AWD (ATTESA E-TS)",
      mileage: 62000,
    },
    mods: [
      "HKS intake",
      "Nismo exhaust",
      "TEIN Flex Z coilovers",
      "Rays TE37SL wheels",
    ],
    likes: 456,
    createdAt: new Date("2024-08-10"),
  },
  {
    id: "c5",
    ownerId: "4",
    ownerName: "Emma Takahashi",
    ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma",
    make: "Subaru",
    model: "WRX STI",
    year: 2006,
    color: "World Rally Blue",
    description:
      "Hawkeye STI built for stage rally. Full roll cage, rally suspension, and skid plates. This car has seen more dirt roads than pavement.",
    images: [
      "/demo/wrx-sti.jpg",
    ],
    specs: {
      engine: "EJ257 2.5L Turbo Boxer-4",
      horsepower: 380,
      transmission: "6-Speed Manual",
      drivetrain: "AWD",
      mileage: 94000,
    },
    mods: [
      "Cusco roll cage",
      "Rally Armor mudflaps",
      "King rally springs",
      "Blouch turbo",
      "Grimspeed TMIC",
    ],
    likes: 198,
    createdAt: new Date("2024-09-05"),
  },
  {
    id: "c6",
    ownerId: "5",
    ownerName: "Diego Martinez",
    ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego",
    make: "Chevrolet",
    model: "Impala",
    year: 1964,
    color: "Candy Apple Red",
    description:
      "Full custom lowrider build. Candy paint with gold leaf, custom interior, and a competition hydraulic setup. This car turns heads everywhere it goes.",
    images: [
      "/demo/impala-lowrider.jpg",
    ],
    specs: {
      engine: "350 Small Block V8",
      horsepower: 290,
      transmission: "TH350 Automatic",
      drivetrain: "RWD",
      mileage: 78000,
    },
    mods: [
      "Candy paint",
      "Gold leaf pinstriping",
      "4-pump hydraulic setup",
      "Custom tuck & roll interior",
      "Zenith wire wheels",
    ],
    likes: 367,
    createdAt: new Date("2024-04-20"),
  },
  {
    id: "c7",
    ownerId: "3",
    ownerName: "Marcus Johnson",
    ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus",
    make: "Dodge",
    model: "Challenger SRT Hellcat",
    year: 2023,
    color: "Pitch Black",
    description:
      "717hp straight from the factory. The last of the V8 muscle cars. Drag pack with the widebody kit. Quarter mile in the low 11s.",
    images: [
      "/demo/challenger-hellcat.jpg",
    ],
    specs: {
      engine: "6.2L Supercharged HEMI V8",
      horsepower: 717,
      transmission: "8-Speed Automatic",
      drivetrain: "RWD",
      mileage: 8500,
    },
    mods: [
      "Drag radials",
      "Catch can",
      "Cold air intake",
      "Hellcat Performance exhaust",
    ],
    likes: 445,
    createdAt: new Date("2024-10-15"),
  },
  {
    id: "c8",
    ownerId: "2",
    ownerName: "Sarah Chen",
    ownerPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah",
    make: "Porsche",
    model: "911 Carrera S (992)",
    year: 2022,
    color: "Chalk",
    description:
      "Daily driver that happens to be one of the best sports cars ever made. PDK for the commute, Sport Plus for the canyons. No compromises.",
    images: [
      "/demo/911-carrera.jpg",
    ],
    specs: {
      engine: "3.0L Twin-Turbo Flat-6",
      horsepower: 443,
      transmission: "8-Speed PDK",
      drivetrain: "RWD",
      mileage: 12000,
    },
    mods: [
      "Sport exhaust",
      "PCCB ceramic brakes",
      "Sport Chrono package",
    ],
    likes: 389,
    createdAt: new Date("2024-11-01"),
  },
];

const DEMO_ACTIVITY_SHIFT = demoDate(-1, 10).getTime() - new Date("2025-02-17T10:00:00").getTime();

function demoActivityDate(value: string): Date {
  return new Date(new Date(value).getTime() + DEMO_ACTIVITY_SHIFT);
}

export const mockPosts: Post[] = [
  {
    id: "p1",
    authorId: "1",
    authorName: "Alex Rivera",
    authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex",
    content:
      "Just hit 650whp on the dyno! 🏎️ The single turbo conversion on the Supra is finally dialed in. E85 tune is making some serious power. Can't wait to take this to the track next weekend!",
    images: [
      "/demo/supra-mk4.jpg",
    ],
    carTag: { make: "Toyota", model: "Supra MK4", year: 1994, carId: "c1" },
    likes: 89,
    comments: 23,
    isLiked: false,
    createdAt: demoActivityDate("2025-02-15T10:30:00"),
  },
  {
    id: "p2",
    authorId: "3",
    authorName: "Marcus Johnson",
    authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus",
    content:
      "5 years in the making. The Eleanor build is finally complete. Every bolt, every panel, every stitch done by hand. This is what passion looks like. Frame-off restoration done right.",
    images: [
      "/demo/mustang-eleanor.jpg",
    ],
    carTag: { make: "Ford", model: "Mustang GT500", year: 1967, carId: "c3" },
    likes: 234,
    comments: 56,
    isLiked: true,
    createdAt: demoActivityDate("2025-02-14T16:45:00"),
  },
  {
    id: "p3",
    authorId: "4",
    authorName: "Emma Takahashi",
    authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma",
    content:
      "Stage rally prep is done! New King springs, fresh skid plates, and the Blouch turbo is spooling beautifully. The Hawkeye is ready to eat dirt this weekend. Who else is competing at Oregon Trail Rally?",
    images: [
      "/demo/wrx-sti.jpg",
    ],
    carTag: { make: "Subaru", model: "WRX STI", year: 2006, carId: "c5" },
    likes: 67,
    comments: 18,
    isLiked: false,
    createdAt: demoActivityDate("2025-02-14T09:15:00"),
  },
  {
    id: "p4",
    authorId: "2",
    authorName: "Sarah Chen",
    authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah",
    content:
      "Morning canyon run in the 992. There's nothing quite like a flat-six singing through the mountains at sunrise. The Chalk color looks absolutely stunning in golden hour light.",
    images: [
      "/demo/911-carrera.jpg",
    ],
    carTag: { make: "Porsche", model: "911 Carrera S", year: 2022, carId: "c8" },
    likes: 156,
    comments: 34,
    isLiked: true,
    createdAt: demoActivityDate("2025-02-13T07:30:00"),
  },
  {
    id: "p5",
    authorId: "5",
    authorName: "Diego Martinez",
    authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego",
    content:
      "Took the Impala to the hop competition last night and brought home the trophy! The 4-pump setup was hitting 56 inches. Candy paint was glowing under the lights. Lowrider life forever 🏆",
    images: [
      "/demo/impala-lowrider.jpg",
    ],
    carTag: { make: "Chevrolet", model: "Impala", year: 1964, carId: "c6" },
    likes: 198,
    comments: 42,
    isLiked: false,
    createdAt: demoActivityDate("2025-02-12T22:00:00"),
  },
  {
    id: "p6",
    authorId: "3",
    authorName: "Marcus Johnson",
    authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus",
    content:
      "Took the Hellcat to the strip today. 11.2 @ 127mph on drag radials. This 717hp monster is barely broken in. Factory muscle cars are absolutely insane these days.",
    images: [
      "/demo/challenger-hellcat.jpg",
    ],
    carTag: { make: "Dodge", model: "Challenger SRT Hellcat", year: 2023, carId: "c7" },
    likes: 312,
    comments: 67,
    isLiked: true,
    createdAt: demoActivityDate("2025-02-12T18:30:00"),
  },
];

function demoDate(dayOffset: number, hour: number): Date {
  const date = new Date();
  date.setHours(hour, 0, 0, 0);
  date.setDate(date.getDate() + dayOffset);
  return date;
}

export const mockEvents: CarEvent[] = [
  {
    id: "e1",
    title: "Cars & Coffee - LA Edition",
    description:
      "The biggest weekly car meet on the West Coast. All makes and models welcome. Premium parking available for show cars. Food trucks, vendors, and great vibes every Saturday morning.",
    image:
      "https://images.unsplash.com/photo-1558618666-fcd25c85f82e?w=800&q=80",
    date: demoDate(2, 7),
    endDate: demoDate(2, 11),
    location: "Malibu, CA",
    address: "23000 Pacific Coast Highway, Malibu, CA 90265",
    coordinates: { lat: 34.0259, lng: -118.7798 },
    organizer: "SoCal Car Culture",
    attendees: 347,
    maxAttendees: 500,
    category: "cars-and-coffee",
    tags: ["weekly", "all-makes", "family-friendly", "food-trucks"],
    isAttending: true,
  },
  {
    id: "e2",
    title: "Track Day @ Laguna Seca",
    description:
      "Open lapping day at the legendary WeatherTech Raceway Laguna Seca. All skill levels welcome with instructor ride-alongs available. Tackle the famous Corkscrew!",
    image:
      "https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?w=800&q=80",
    date: demoDate(5, 8),
    endDate: demoDate(5, 17),
    location: "Monterey, CA",
    address: "1021 Monterey-Salinas Hwy, Salinas, CA 93908",
    coordinates: { lat: 36.5841, lng: -121.7535 },
    organizer: "West Coast Track Days",
    attendees: 89,
    maxAttendees: 120,
    category: "track-day",
    tags: ["track-day", "all-levels", "instructors", "laguna-seca"],
    isAttending: false,
  },
  {
    id: "e3",
    title: "Japanese Classics Car Show",
    description:
      "Annual celebration of Japanese automotive excellence. Featuring vintage Datsuns, classic Toyotas, rare Hondas, and everything JDM. Awards for best in show, most original, and best modified.",
    image:
      "/demo/supra-mk4.jpg",
    date: demoDate(9, 9),
    endDate: demoDate(9, 16),
    location: "Long Beach, CA",
    address: "300 E Shoreline Dr, Long Beach, CA 90802",
    coordinates: { lat: 33.7627, lng: -118.1896 },
    organizer: "JDM Legends Foundation",
    attendees: 234,
    maxAttendees: 400,
    category: "car-show",
    tags: ["jdm", "japanese", "classic", "awards", "vendors"],
    isAttending: true,
  },
  {
    id: "e4",
    title: "Sunset Cruise - PCH",
    description:
      "Join fellow enthusiasts for a scenic cruise down the Pacific Coast Highway. Starting at Santa Monica Pier, we'll cruise to Neptune's Net in Malibu. All vehicles welcome!",
    image:
      "/demo/911-carrera.jpg",
    date: demoDate(3, 16),
    endDate: demoDate(3, 19),
    location: "Santa Monica, CA",
    address: "200 Santa Monica Pier, Santa Monica, CA 90401",
    coordinates: { lat: 34.0089, lng: -118.4984 },
    organizer: "Pacific Cruisers",
    attendees: 156,
    maxAttendees: 200,
    category: "cruise",
    tags: ["cruise", "scenic", "pch", "sunset", "social"],
    isAttending: false,
  },
  {
    id: "e5",
    title: "Drift Night - Irwindale Speedway",
    description:
      "Open drift night at the House of Drift. Practice your slides on the banked oval. All skill levels from beginners to pros. Loaner helmets available. Tire vendors on-site.",
    image:
      "https://images.unsplash.com/photo-1544636331-e26879cd4d9b?w=800&q=80",
    date: demoDate(4, 18),
    endDate: demoDate(4, 23),
    location: "Irwindale, CA",
    address: "500 Speedway Dr, Irwindale, CA 91706",
    coordinates: { lat: 34.1061, lng: -117.9859 },
    organizer: "Formula Drift Academy",
    attendees: 178,
    maxAttendees: 250,
    category: "drift",
    tags: ["drift", "night-event", "all-levels", "tire-vendors"],
    isAttending: true,
  },
  {
    id: "e6",
    title: "Muscle Car Swap Meet",
    description:
      "Huge swap meet dedicated to American muscle cars. Find rare parts, NOS components, and classic car accessories. Vendor spaces still available. Free admission for buyers.",
    image:
      "/demo/mustang-eleanor.jpg",
    date: demoDate(12, 6),
    endDate: demoDate(12, 14),
    location: "Pomona, CA",
    address: "1101 W McKinley Ave, Pomona, CA 91768",
    coordinates: { lat: 34.0587, lng: -117.7546 },
    organizer: "SoCal Muscle Association",
    attendees: 412,
    category: "swap-meet",
    tags: ["swap-meet", "muscle-cars", "parts", "vendors", "free-admission"],
    isAttending: false,
  },
  {
    id: "e7",
    title: "EV & Hybrid Showcase",
    description:
      "The future of automotive is here! Check out the latest EVs, hybrids, and electric conversions. Test drives available. Panel discussions with industry leaders.",
    image:
      "https://images.unsplash.com/photo-1593941707882-a5bba14938c7?w=800&q=80",
    date: demoDate(16, 10),
    endDate: demoDate(16, 17),
    location: "Santa Monica, CA",
    address: "Barker Hangar, 3021 Airport Ave, Santa Monica, CA 90405",
    coordinates: { lat: 33.9903, lng: -118.4504 },
    organizer: "Green Auto Alliance",
    attendees: 267,
    maxAttendees: 600,
    category: "car-show",
    tags: ["ev", "hybrid", "electric", "test-drives", "future"],
    isAttending: false,
  },
  {
    id: "e8",
    title: "Lowrider Super Show",
    description:
      "The legendary Super Show returns! Hop competitions, best of show awards, live music, and the sickest lowriders from across the country. This is the one you don't want to miss.",
    image:
      "/demo/impala-lowrider.jpg",
    date: demoDate(23, 11),
    endDate: demoDate(23, 20),
    location: "Los Angeles, CA",
    address: "Los Angeles Convention Center, 1201 S Figueroa St, LA, CA 90015",
    coordinates: { lat: 34.0407, lng: -118.2691 },
    organizer: "Lowrider Magazine",
    attendees: 1823,
    maxAttendees: 3000,
    category: "car-show",
    tags: ["lowrider", "hop-competition", "live-music", "awards", "vendors"],
    isAttending: true,
  },
];

/** Clearly fictional spots used to make the demo map and detail flow useful. */
export const mockSpots: Spot[] = [
  {
    id: "demo-spot-1",
    spotterId: "2",
    spotterName: "Sarah Chen",
    spotterPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah",
    images: [
      "/demo/911-carrera.jpg",
      "/demo/911-carrera-rear.jpg",
    ],
    make: "Porsche",
    model: "911 Carrera S",
    year: 2022,
    color: "Chalk",
    notes: "Fictional demo spot near the overlook.",
    confidence: 0.96,
    locationLabel: "Mulholland overlook",
    coordinates: { lat: 34.1158, lng: -118.5965 },
    createdAt: demoDate(-1, 10),
  },
  {
    id: "demo-spot-2",
    spotterId: "4",
    spotterName: "Emma Takahashi",
    spotterPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma",
    images: [
      "/demo/supra-mk4.jpg",
    ],
    make: "Toyota",
    model: "Supra MK4",
    year: 1994,
    color: "Renaissance Red",
    notes: "Fictional demo spot from Saturday cruise.",
    confidence: 0.91,
    locationLabel: "Santa Monica meetup",
    coordinates: { lat: 34.0195, lng: -118.4912 },
    createdAt: demoDate(-3, 16),
  },
  {
    id: "demo-spot-3",
    spotterId: "5",
    spotterName: "Diego Martinez",
    spotterPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego",
    images: [
      "/demo/mustang-eleanor.jpg",
    ],
    make: "Ford",
    model: "Mustang GT",
    year: 1967,
    color: "Highland Green",
    notes: "Fictional demo spot; details are for preview only.",
    confidence: 0.88,
    locationLabel: "Downtown LA",
    coordinates: { lat: 34.0407, lng: -118.2468 },
    createdAt: demoDate(-6, 13),
  },
];

export const mockComments: Record<string, Comment[]> = {
  p1: [
    { id: "cm1", postId: "p1", authorId: "3", authorName: "Marcus Johnson", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus", content: "650whp on a single turbo 2J is insane! What boost pressure are you running?", likes: 12, createdAt: demoActivityDate("2025-02-15T11:00:00") },
    { id: "cm2", postId: "p1", authorId: "2", authorName: "Sarah Chen", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah", content: "The Supra looks amazing! E85 really makes a difference on these builds.", likes: 8, createdAt: demoActivityDate("2025-02-15T11:30:00") },
    { id: "cm3", postId: "p1", authorId: "4", authorName: "Emma Takahashi", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma", content: "That's more power than my STI will ever make 😂 Clean build!", likes: 5, createdAt: demoActivityDate("2025-02-15T12:15:00") },
    { id: "cm4", postId: "p1", authorId: "5", authorName: "Diego Martinez", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego", content: "2JZ + single turbo = perfection. What's the quarter mile time?", likes: 3, createdAt: demoActivityDate("2025-02-15T14:00:00") },
  ],
  p2: [
    { id: "cm5", postId: "p2", authorId: "1", authorName: "Alex Rivera", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex", content: "This is absolutely stunning. Frame-off restorations are a whole different level of dedication.", likes: 18, createdAt: demoActivityDate("2025-02-14T17:00:00") },
    { id: "cm6", postId: "p2", authorId: "5", authorName: "Diego Martinez", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego", content: "Now THAT'S a build. Eleanor would be proud 🙌", likes: 14, createdAt: demoActivityDate("2025-02-14T17:30:00") },
    { id: "cm7", postId: "p2", authorId: "4", authorName: "Emma Takahashi", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma", content: "The attention to detail is incredible. How many hours did you put into this?", likes: 9, createdAt: demoActivityDate("2025-02-14T18:00:00") },
  ],
  p3: [
    { id: "cm8", postId: "p3", authorId: "1", authorName: "Alex Rivera", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex", content: "Go get 'em! Hawkeyes are the best looking STIs and that's a hill I'll die on.", likes: 7, createdAt: demoActivityDate("2025-02-14T10:00:00") },
    { id: "cm9", postId: "p3", authorId: "2", authorName: "Sarah Chen", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah", content: "Rally builds are so cool. The Blouch turbo is a great choice for the EJ257.", likes: 4, createdAt: demoActivityDate("2025-02-14T10:45:00") },
  ],
  p4: [
    { id: "cm10", postId: "p4", authorId: "1", authorName: "Alex Rivera", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex", content: "Chalk 992 is chef's kiss. What canyon route do you usually hit?", likes: 11, createdAt: demoActivityDate("2025-02-13T08:00:00") },
    { id: "cm11", postId: "p4", authorId: "3", authorName: "Marcus Johnson", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus", content: "The flat-six sound at sunrise hits different. Beautiful shot!", likes: 9, createdAt: demoActivityDate("2025-02-13T08:30:00") },
  ],
  p5: [
    { id: "cm12", postId: "p5", authorId: "3", authorName: "Marcus Johnson", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus", content: "56 inches?! That's competition level! Congrats on the trophy 🏆", likes: 15, createdAt: demoActivityDate("2025-02-12T22:30:00") },
    { id: "cm13", postId: "p5", authorId: "1", authorName: "Alex Rivera", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex", content: "Lowrider culture is unmatched. That candy paint must be insane in person.", likes: 10, createdAt: demoActivityDate("2025-02-12T23:00:00") },
  ],
  p6: [
    { id: "cm14", postId: "p6", authorId: "1", authorName: "Alex Rivera", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex", content: "11.2 is absolutely moving! Are you on stock pulleys still?", likes: 8, createdAt: demoActivityDate("2025-02-12T19:00:00") },
    { id: "cm15", postId: "p6", authorId: "5", authorName: "Diego Martinez", authorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego", content: "717hp from the factory is just wild. These Hellcats are something else.", likes: 6, createdAt: demoActivityDate("2025-02-12T19:30:00") },
  ],
};

export const mockConversations: Conversation[] = [
  {
    id: "conv1",
    participantId: "2",
    participantName: "Sarah Chen",
    participantPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah",
    lastMessage: "That canyon route sounds perfect! Let me know when you're heading out next.",
    lastMessageTime: demoActivityDate("2025-02-17T09:30:00"),
    unread: 2,
  },
  {
    id: "conv2",
    participantId: "3",
    participantName: "Marcus Johnson",
    participantPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus",
    lastMessage: "The GT500 is coming to Cars & Coffee this Saturday. You bringing the Supra?",
    lastMessageTime: demoActivityDate("2025-02-16T18:45:00"),
    unread: 0,
  },
  {
    id: "conv3",
    participantId: "4",
    participantName: "Emma Takahashi",
    participantPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma",
    lastMessage: "Rally was insane! The STI handled the mud sections like a champ 🏁",
    lastMessageTime: demoActivityDate("2025-02-16T14:20:00"),
    unread: 1,
  },
  {
    id: "conv4",
    participantId: "5",
    participantName: "Diego Martinez",
    participantPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego",
    lastMessage: "I'll send you the contact for the pinstriper. He's the best in Houston.",
    lastMessageTime: demoActivityDate("2025-02-15T21:00:00"),
    unread: 0,
  },
];

export const mockDirectMessages: Record<string, DirectMessage[]> = {
  conv1: [
    { id: "dm1", receipt: "read", conversationId: "conv1", senderId: "1", content: "Hey Sarah! Loved your canyon run post. What route was that?", timestamp: demoActivityDate("2025-02-17T08:00:00") },
    { id: "dm2", conversationId: "conv1", senderId: "2", content: "Thanks! It's the Angeles Crest Highway loop. Absolutely amazing early morning with no traffic.", timestamp: demoActivityDate("2025-02-17T08:15:00") },
    { id: "dm3", receipt: "read", conversationId: "conv1", senderId: "1", content: "I've been wanting to hit that in the R34. Would it be too much car for those roads?", timestamp: demoActivityDate("2025-02-17T08:30:00") },
    { id: "dm4", conversationId: "conv1", senderId: "2", content: "The R34 would be perfect actually! The road is well maintained and the turns are wide enough. Just watch for gravel on some of the shaded corners.", timestamp: demoActivityDate("2025-02-17T09:00:00") },
    { id: "dm5", conversationId: "conv1", senderId: "2", content: "That canyon route sounds perfect! Let me know when you're heading out next.", timestamp: demoActivityDate("2025-02-17T09:30:00") },
  ],
  conv2: [
    { id: "dm6", conversationId: "conv2", senderId: "3", content: "Yo Alex! Cars & Coffee this Saturday at Malibu. You in?", timestamp: demoActivityDate("2025-02-16T17:00:00") },
    { id: "dm7", receipt: "read", conversationId: "conv2", senderId: "1", content: "100%! I'll bring the Supra. Just finished the new exhaust setup.", timestamp: demoActivityDate("2025-02-16T17:30:00") },
    { id: "dm8", conversationId: "conv2", senderId: "3", content: "Nice! I'm bringing the Eleanor. First public showing since the restoration.", timestamp: demoActivityDate("2025-02-16T18:00:00") },
    { id: "dm9", receipt: "delivered", conversationId: "conv2", senderId: "1", content: "That's going to steal the show for sure. What time are you getting there?", timestamp: demoActivityDate("2025-02-16T18:15:00") },
    { id: "dm10", conversationId: "conv2", senderId: "3", content: "The GT500 is coming to Cars & Coffee this Saturday. You bringing the Supra?", timestamp: demoActivityDate("2025-02-16T18:45:00") },
  ],
  conv3: [
    { id: "dm11", conversationId: "conv3", senderId: "4", content: "Hey! Are you going to the Oregon Trail Rally next month?", timestamp: demoActivityDate("2025-02-16T12:00:00") },
    { id: "dm12", receipt: "read", conversationId: "conv3", senderId: "1", content: "I've been thinking about it! Is spectating worth the drive from LA?", timestamp: demoActivityDate("2025-02-16T12:30:00") },
    { id: "dm13", conversationId: "conv3", senderId: "4", content: "Absolutely! The stages through the forests are incredible to watch. Plus there's a huge car culture scene around it.", timestamp: demoActivityDate("2025-02-16T13:00:00") },
    { id: "dm14", conversationId: "conv3", senderId: "4", content: "Rally was insane! The STI handled the mud sections like a champ 🏁", timestamp: demoActivityDate("2025-02-16T14:20:00") },
  ],
  conv4: [
    { id: "dm15", conversationId: "conv4", senderId: "5", content: "Bro your Supra is fire. Have you ever thought about getting pinstriping done?", timestamp: demoActivityDate("2025-02-15T19:00:00") },
    { id: "dm16", receipt: "delivered", conversationId: "conv4", senderId: "1", content: "Actually yeah! I've been looking for someone who can do old school flame pinstriping. Know anyone?", timestamp: demoActivityDate("2025-02-15T19:30:00") },
    { id: "dm17", conversationId: "conv4", senderId: "5", content: "I'll send you the contact for the pinstriper. He's the best in Houston.", timestamp: demoActivityDate("2025-02-15T21:00:00") },
  ],
};

export const mockNotifications: Notification[] = [
  { id: "n1", type: "like", actorName: "Sarah Chen", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah", actorId: "2", message: "liked your post about the Supra dyno results", targetUrl: "/", read: false, createdAt: demoActivityDate("2025-02-17T10:00:00") },
  { id: "n2", type: "comment", actorName: "Marcus Johnson", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus", actorId: "3", message: "commented on your Supra post: \"650whp on a single turbo 2J is insane!\"", targetUrl: "/", read: false, createdAt: demoActivityDate("2025-02-17T09:45:00") },
  { id: "n3", type: "follow", actorName: "Emma Takahashi", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma", actorId: "4", message: "started following you", targetUrl: "/user/4", read: false, createdAt: demoActivityDate("2025-02-17T08:30:00") },
  { id: "n4", type: "event", actorName: "SoCal Car Culture", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=SoCal", actorId: "org1", message: "Cars & Coffee - LA Edition is happening this Saturday!", targetUrl: "/events/e1", read: true, createdAt: demoActivityDate("2025-02-16T12:00:00") },
  { id: "n5", type: "like", actorName: "Diego Martinez", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego", actorId: "5", message: "liked your Skyline GT-R in the Garage", targetUrl: "/garage/c4", read: true, createdAt: demoActivityDate("2025-02-16T10:30:00") },
  { id: "n6", type: "comment", actorName: "Sarah Chen", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Sarah", actorId: "2", message: "commented: \"E85 really makes a difference on these builds.\"", targetUrl: "/", read: true, createdAt: demoActivityDate("2025-02-15T14:00:00") },
  { id: "n7", type: "follow", actorName: "Diego Martinez", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Diego", actorId: "5", message: "started following you", targetUrl: "/user/5", read: true, createdAt: demoActivityDate("2025-02-15T11:00:00") },
  { id: "n8", type: "event", actorName: "Formula Drift Academy", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=FD", actorId: "org2", message: "Drift Night at Irwindale is almost full — only 72 spots left!", targetUrl: "/events/e5", read: true, createdAt: demoActivityDate("2025-02-14T16:00:00") },
  { id: "n9", type: "mention", actorName: "Marcus Johnson", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Marcus", actorId: "3", message: "mentioned you in a post: \"@Alex should bring the Supra to the strip!\"", targetUrl: "/", read: true, createdAt: demoActivityDate("2025-02-14T09:00:00") },
  { id: "n10", type: "like", actorName: "Emma Takahashi", actorPhoto: "https://api.dicebear.com/9.x/avataaars/svg?seed=Emma", actorId: "4", message: "liked your Supra MK4 in the Garage", targetUrl: "/garage/c1", read: true, createdAt: demoActivityDate("2025-02-13T20:00:00") },
];
