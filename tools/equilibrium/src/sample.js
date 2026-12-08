// Sample scenario shown on first load.
export const SAMPLE = {
  title: 'Sample: Fall 1901, the fight for Belgium',
  position: `France: A Bur, A Pic, F Eng
Germany: A Ruh, F Hol, A Mun
England: F Nth, F Lon, A Yor`,
  sides: { France: 'A', Germany: 'B' },
  sideNames: { A: 'France', B: 'Germany' },
  neutralOrders: '',
  sets: {
    A: [
      { name: 'Pic to Bel', text: 'A Pic - Bel\nF Eng S A Pic - Bel\nA Bur H' },
      { name: 'Bur to Bel', text: 'A Bur - Bel\nA Pic S A Bur - Bel\nF Eng H' },
      { name: 'Bel, all in', text: 'A Pic - Bel\nF Eng S A Pic - Bel\nA Bur S A Pic - Bel' },
      { name: 'Strike Munich', text: 'A Bur - Mun\nA Pic - Bur\nF Eng - Bel' },
    ],
    B: [
      { name: 'Hol to Bel', text: 'F Hol - Bel\nA Ruh S F Hol - Bel\nA Mun H' },
      { name: 'Into Burgundy', text: 'A Ruh - Bur\nA Mun S A Ruh - Bur\nF Hol - Bel' },
      { name: 'Ruh to Bel', text: 'A Ruh - Bel\nF Hol S A Ruh - Bel\nA Mun - Bur' },
      { name: 'Hold', text: '' },
    ],
  },
  judgments: { A: [], B: [] },
};
