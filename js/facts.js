'use strict';

// The numbers a player reads for each ability, level by level. Which ones, and what they are called, is in
// data/facts.json; the values come from the same data the engine plays with, so they cannot disagree. No DOM here.

function shownNumber(raw, unit) {
  const value = Math.abs(parseFloat(raw)) * (unit === 'share' ? 100 : 1);
  return String(+value.toFixed(2)).replace('.', ',');
}

// [{ label, values: ['80', '160', ...], unit }]. One value if every level has the same.
function abilityFacts(key) {
  const info = DB.abilities[key];
  const facts = DB.facts[key].map(([label, name, unit]) => {
    const value = name === 'dmg' ? info.dmg : info.attrib.find((entry) => entry.key === name).value;
    return { label, unit: unit === 's' ? ' s' : unit ? '%' : '', values: [].concat(value).map((raw) => shownNumber(raw, unit)) };
  });
  const cooldowns = [].concat(info.cd === undefined ? [] : info.cd).map((raw) => shownNumber(raw));
  if (cooldowns.length > 1) facts.push({ label: 'Recarga', unit: ' s', values: cooldowns });
  for (const fact of facts) if (fact.values.every((value) => value === fact.values[0])) fact.values.length = 1;
  return facts;
}

// In one line, for where there is little room.
function factText(fact) {
  return `${fact.label} ${fact.values.join('/')}${fact.unit}`;
}
