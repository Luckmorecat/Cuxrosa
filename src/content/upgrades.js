"use strict";

/* What level-ups, shrines and chests can give. The numbers behind tomes, relics and blessings are applied in
   recomputeStats() (stats.js). */

const RARITIES = [
  { id: "common",    label: "Common",    weight: 56, mult: 1.00 },
  { id: "uncommon",  label: "Uncommon",  weight: 26, mult: 1.30 },
  { id: "rare",      label: "Rare",      weight: 12, mult: 1.65 },
  { id: "epic",      label: "Epic",      weight: 4.5, mult: 2.10 },
  { id: "legendary", label: "Legendary", weight: 1.5, mult: 2.60 },
];

const TOMES = {
  might:    { id: "might",    name: "Might Tome",    icon: "💪", desc: "+18% Damage to all weapons." },
  haste:    { id: "haste",    name: "Haste Tome",    icon: "⏱️", desc: "+14% Attack Speed." },
  size:     { id: "size",     name: "Size Tome",     icon: "📐", desc: "+16% Attack Size & AoE." },
  quantity: { id: "quantity", name: "Quantity Tome", icon: "➕", desc: "+1 Projectile / Bolt / Slash." },
  agility:  { id: "agility",  name: "Agility Tome",  icon: "💨", desc: "+12% Move Speed & Jump Power." },
  luck:     { id: "luck",     name: "Luck Tome",     icon: "🍀", desc: "+10% Crit Chance & better rarity odds." },
  vitality: { id: "vitality", name: "Vitality Tome", icon: "❤️", desc: "+25 Max HP, +1.2 HP/s Regen & heal 25." },
};

const RELICS = [
  { id: "boots",   name: "Springy Boots",   icon: "🥾", desc: "+1 Extra Jump & +15% Airborne Damage." },
  { id: "magnet",  name: "Magnet Ring",     icon: "🧲", desc: "+45% XP & Gold pickup radius." },
  { id: "spiky",   name: "Spiky Pauldrons", icon: "🦔", desc: "+12% Armor & reflect 25 dmg on hit." },
  { id: "greaves", name: "Turbo Greaves",   icon: "🔥", desc: "+20% Slide speed & fire trail while sliding." },
  { id: "fang",    name: "Vampiric Fang",   icon: "🧛", desc: "+2.5% Lifesteal on weapon hits." },
  { id: "charm",   name: "Bonk Charm",      icon: "🔨", desc: "+25% Knockback & +20% Crit Damage." },
  { id: "clover",  name: "Lucky Clover",    icon: "✨", desc: "+15% Luck & +20% Gold / XP gain." },
  { id: "aegis",   name: "Aegis Bubble",    icon: "🫧", desc: "+30 Regenerating Shield." },
];

const SHRINE_BLESSINGS = [
  { id: "s_jump",   name: "Skyward Boon",   icon: "🦅", desc: "+1 Extra Jump & +10% Move Speed." },
  { id: "s_heal",   name: "Vital Spring",   icon: "💖", desc: "Restore 45% HP & gain +20 Max HP." },
  { id: "s_speed",  name: "Windstrider",    icon: "🌪️", desc: "+20% Move Speed & Slide Power." },
  { id: "s_crit",   name: "Sharp Edge",     icon: "🎯", desc: "+15% Crit Chance & +25% Crit Damage." },
  { id: "s_magnet", name: "Greedy Aura",    icon: "🧲", desc: "+35% Pickup Range & +20% Gold." },
  { id: "s_weapon", name: "Forge Blessing", icon: "🛠️", desc: "Free upgrade to a random equipped weapon!" },
];

