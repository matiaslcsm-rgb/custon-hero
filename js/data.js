'use strict';

// Loads the Dota reference data and the current batch. No game rules here.

const DB = { heroes: {}, abilities: {}, heroAbilities: {}, items: {}, batch: null, waves: null, names: null, looks: null, facts: {}, icons: {}, counters: [] };

async function loadJson(file) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  return response.json();
}

async function loadDB() {
  const [heroes, abilities, heroAbilities, items, batch, waves, names, looks, icons, facts, counters] = await Promise.all([
    loadJson('data/dota/heroes.json'),
    loadJson('data/dota/abilities.json'),
    loadJson('data/dota/hero_abilities.json'),
    loadJson('data/dota/items.json'),
    loadJson('data/batch1.json'),
    loadJson('data/waves.json'),
    loadJson('data/names.json'),
    loadJson('data/looks.json'),
    loadJson('data/icons.json'),
    loadJson('data/facts.json'),
    loadJson('data/counters.json'),
  ]);
  // heroes.json is keyed by numeric id; the rest of the data uses the npc_dota_hero_* name.
  for (const hero of Object.values(heroes)) DB.heroes[hero.name] = hero;
  DB.abilities = abilities;
  DB.heroAbilities = heroAbilities;
  DB.items = Object.assign(items, counters.items);
  DB.counters = Object.keys(counters.items);
  // Our own recipes, made of parts the shop already sells (Dota's would bring 9 more items that only serve as parts).
  for (const [key, parts] of Object.entries(batch.recipes || {})) items[key].components = parts;
  // Our own numbers for some heroes, over the reference data (tuned with the bench).
  for (const [key, changes] of Object.entries(batch.tuning)) Object.assign(DB.heroes[key], changes);
  // And for some abilities: the value to change and its numbers, level by level.
  for (const [key, changes] of Object.entries(batch.abilityTuning)) {
    for (const [name, value] of Object.entries(changes)) {
      if (name === 'cd' || name === 'mc' || name === 'dmg') DB.abilities[key][name] = value;
      else {
        const entry = DB.abilities[key].attrib.find((attrib) => attrib.key === name);
        if (entry) entry.value = value;
        else if (name === 'abilitycastrange') DB.abilities[key].attrib.push({ key: name, value }); // some have none in the data
        else throw new Error(`${key} has no value "${name}" to tune`);
      }
    }
  }
  DB.batch = batch;
  DB.waves = waves;
  DB.names = names;
  DB.looks = looks;
  DB.icons = icons.icons;
  DB.facts = facts.abilities;
  // The page that looks up the Dota data keeps the original names (js/datos.js).
  if (!globalThis.KEEP_DOTA_NAMES) applyNames(names);
}

// What the player reads: our names, over the reference data.
function applyNames(names) {
  for (const [key, title] of Object.entries(names.heroes)) DB.heroes[key].title = title;
  for (const [key, [title, text]] of Object.entries(names.abilities)) Object.assign(DB.abilities[key], { dname: title, desc: text });
  for (const [key, title] of Object.entries(names.items)) DB.items[key].dname = title;
}

// The heroes of the current batch, with their draftable abilities resolved.
function batchHeroes() {
  return DB.batch.heroes.map((entry) => ({
    data: DB.heroes[entry.key],
    abilities: entry.abilities.map((key) => Object.assign({ key }, DB.abilities[key])),
  }));
}

function heroByName(localizedName) {
  return Object.values(DB.heroes).find((hero) => hero.localized_name === localizedName);
}
