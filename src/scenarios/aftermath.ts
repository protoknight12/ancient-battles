import type { Aftermath } from '../sim/types';

/**
 * What really happened in each premade battle, by battle id: shown when the battle ends, beside what happened in the game.
 * `losses` is [side 0, side 1]. Say where a number comes from and how sure it is.
 */
const ICE: Pick<Aftermath, 'losses' | 'after' | 'sources'> = {
  losses: [
    'The two sides disagree. The Livonian Rhymed Chronicle: 20 brothers of the Order killed and 6 captured. The Novgorod First Chronicle: 400 Germans killed, 50 taken to Novgorod, and Estonians "beyond number".',
    'Not recorded.',
  ],
  after: [
    'The crusaders asked for peace that same year. They gave up Pskov and the other lands they had taken from Novgorod, and prisoners were exchanged.',
    'The Narva river and Lake Peipus stayed the border between Catholic and Orthodox lands for centuries.',
    'Alexander, called Nevsky after his victory on the Neva in 1240, later became a saint of the Russian Orthodox Church. His fame made the battle look larger than it probably was.',
  ],
  sources: 'Novgorod First Chronicle; Livonian Rhymed Chronicle.',
};

export const AFTERMATH: Record<string, Aftermath> = {
  'thermopylae-1': {
    losses: [
      'Not recorded for these two days. Herodotus only says that some Spartans fell, but few.',
      'Not recorded for these two days. Herodotus says that the Medes and the Immortals were cut down in great numbers.',
    ],
    after: [
      'On the evening of the second day a local man, Ephialtes of Trachis, told Xerxes of a path over the mountain, the Anopaia. Hydarnes and the Immortals set out by night.',
      'The 1,000 Phocians who guarded the path drew back to a hilltop to defend themselves, and the Immortals passed them by.',
      'Warned at dawn, Leonidas sent most of the Greeks away and stayed with a rearguard. That is the next battle in the list.',
    ],
    differs: [
      'Two days of fighting are pressed into less than ten minutes, and there are fewer attacks than Herodotus describes.',
      'The Greek and Persian fleets were fighting at Artemisium, close by, on the same days. The game leaves that out.',
    ],
    sources: 'Herodotus, Histories 7.210-218.',
  },
  'thermopylae-3': {
    losses: [
      'All the Spartans who stayed, about 700 Thespians and an unknown number of helots died. The Thebans surrendered. Herodotus gives 4,000 Greek dead for the three days.',
      'About 20,000 dead in three days according to Herodotus, who says Xerxes hid most of the bodies. Historians cannot check the number. Two brothers of Xerxes, Abrocomes and Hyperanthes, fell.',
    ],
    after: [
      'Xerxes had the head of Leonidas cut off and set on a stake.',
      'The road to central Greece was open. The Persians occupied Athens, which its people had left, and burned the temples of the Acropolis.',
      'About a month later the Greek fleet won at Salamis, and in 479 BC the Greek army won at Plataea.',
      'The epitaph on the hillock read: "Stranger, tell the Spartans that we lie here, obedient to their words."',
    ],
    differs: [
      'The number of helots is a guess: Herodotus only shows that they were there and that they died.',
      'Why the Thebans stayed is disputed. Herodotus says Leonidas kept them against their will; Plutarch, a man of that region, calls this a slander.',
    ],
    sources: 'Herodotus, Histories 7.219-238 and 8.24-25; Plutarch, On the Malice of Herodotus.',
  },
  gaugamela: {
    losses: [
      'Between 100 (Arrian) and 500 (Diodorus) killed, and very many wounded. Arrian adds that more than 1,000 horses were lost. The writers wanted the number to be small.',
      'Not known. Curtius gives 40,000 dead, Diodorus 90,000, Arrian an impossible 300,000.',
    ],
    after: [
      'Babylon opened its gates, and Mazaeus, who had beaten back Parmenion for hours, became its governor. Susa followed, and then Persepolis, which Alexander burned.',
      'Darius fled to the mountains of Media to raise a new army. In the summer of 330 BC Bessus had him murdered.',
      'The empire that had fought the Greeks at Thermopylae and Salamis was gone. Greek became a language of kings and traders from Egypt to India.',
    ],
    differs: [
      'The Persian army is of a size that historians think possible, not the million men of the ancient writers.',
      'Clouds of dust hid most of this battle from those who fought in it. The game leaves the dust out, so you see more than Alexander did.',
      'How the Persians reached the camp is told in several ways. The game follows Arrian.',
    ],
    sources: 'Arrian, Anabasis 3.8-15; Diodorus 17.56-61; Curtius 4.12-16; Plutarch, Alexander 31-33; Babylonian Astronomical Diaries.',
  },
  cannae: {
    losses: [
      'About 5,700 killed according to Polybius, about 8,000 according to Livy. Most were Gauls.',
      'Livy: 48,200 killed and about 19,000 captured. Polybius: about 70,000 killed. Among them were the consul Paullus and 80 senators.',
    ],
    after: [
      'Capua and much of southern Italy went over to Hannibal, and King Philip V of Macedon became his ally.',
      'Rome did not ask for peace. It armed young boys and 8,000 slaves, avoided great battles against Hannibal, and fought his allies instead.',
      'In 202 BC Scipio, who had survived Cannae as a young officer, beat Hannibal at Zama in Africa.',
      'Generals have studied the encirclement ever since. Schlieffen in Germany planned whole campaigns after it.',
    ],
    differs: [
      'In the game some Romans break out and run. In the real battle very few of those inside the ring got away.',
      'The Romans in the ring were pressed together so tightly that they could not use their weapons. The game shows this by letting them strike less and less hard.',
      'Paullus began the day with the cavalry on the right and rode to the centre later. In the game he is in the centre from the start.',
    ],
    sources: 'Polybius 3.107-117; Livy 22.44-54.',
  },
  salamis: {
    losses: [
      'More than 40 ships, according to Diodorus, who wrote four centuries later.',
      'More than 200 ships, not counting those captured with their crews, according to Diodorus.',
    ],
    after: [
      'Xerxes went back to Asia with part of the army and left Mardonius in Greece with the rest.',
      'In 479 BC the Greeks beat Mardonius at Plataea and the remaining Persian fleet at Mycale. The invasion was over.',
      'Athens, now the strongest power at sea, led the Delian League from 478 BC and turned it into an empire.',
    ],
    differs: [
      'In the game the Greeks lose about twice as many ships as Diodorus gives.',
      'Many of the men in the water drowned, above all on the Persian side, because few of them could swim (Herodotus 8.89). The game counts ships, not men.',
      'Where each squadron stood is still argued over.',
    ],
    sources: 'Herodotus, Histories 8.83-97; Aeschylus, The Persians; Diodorus 11.17-19.',
  },
  jerusalem: {
    losses: [
      'Not reliably recorded. The crusaders had already lost many men in a failed assault on 13 June.',
      'Not recorded. Most of the garrison died. Iftikhar al-Dawla and his guard were allowed to leave for Ascalon.',
    ],
    after: [
      'The crusaders massacred the people of the city, Muslims and Jews, on 15 July and the days after. Many died in the al-Aqsa mosque, and Jews were burned in their synagogue. Modern estimates are from about 3,000 to 10,000 dead. Medieval writers give up to 70,000 or more, which is more than the city could hold.',
      'A few were ransomed or allowed to leave, and refugees carried the news to Damascus and Baghdad.',
      'On 22 July Godfrey was chosen to rule. He refused the title of king. On 12 August he beat the Egyptian relief army at Ascalon.',
      'The Kingdom of Jerusalem held the city until Saladin took it back in 1187. He let its people buy their freedom.',
    ],
    differs: [
      'The game ends when the garrison is beaten and does not show the massacre.',
      'The defenders burned one of the siege towers. In the game towers are only broken by stones.',
      'Two days of assault are pressed into about twelve minutes.',
    ],
    sources: 'Gesta Francorum; Raymond of Aguilers; Albert of Aachen; Ibn al-Athir; modern estimates after T. Madden.',
  },
  ice: {
    ...ICE,
    differs: [
      'The numbers of men are modern guesses. The sources give almost none, so the losses in the game cannot be checked against them.',
      'No early source says that the ice broke. That story became famous through Sergei Eisenstein\'s film Alexander Nevsky (1938). Here the ice holds.',
    ],
  },
  'ice-legend': {
    ...ICE,
    differs: [
      'This is the legend. No early source says that knights drowned in Lake Peipus. The story became famous through Sergei Eisenstein\'s film Alexander Nevsky (1938).',
      'The Livonian Rhymed Chronicle says instead that the dead fell on the grass, so some of the fighting was probably on the shore.',
    ],
  },
  shipka: {
    losses: [
      'About 3,500 to 3,600 killed and wounded, more than 500 of them Bulgarian volunteers. Some give close to 4,000.',
      'From more than 6,500 to almost 10,000 killed and wounded, depending on the source.',
    ],
    after: [
      'Suleiman attacked again on 17 September and failed again. The defenders then held the pass through a terrible winter, in which thousands were lost to frost and illness.',
      'In January 1878, after the fall of Pleven, the Russians and Bulgarians crossed the mountains and captured the Ottoman army below the pass at Sheynovo.',
      'The Treaty of San Stefano (3 March 1878) created a large Bulgarian state. The Congress of Berlin cut it down in the same year.',
      'Ivan Vazov\'s poem "The Volunteers at Shipka" made the defence part of Bulgaria\'s national memory. The Freedom Monument stands on the summit.',
    ],
    differs: [
      'When the ammunition ran out, the defenders threw rocks, tree trunks and even the bodies of the dead down on the attackers. The game tells this in a caption but does not show it.',
      'Heat, thirst and tiredness, which were as hard on the men as the fighting, are not simulated.',
      'Where the single battalions stood is approximate.',
    ],
    sources: 'Accounts of the Russo-Turkish War 1877-78; the loss figures differ between Russian, Bulgarian and Western works.',
  },
  slivnitsa: {
    losses: [
      'About 1,800 to 2,300 killed and wounded.',
      'About 2,100 to 6,800 killed and wounded: the sources disagree widely.',
    ],
    after: [
      'The Bulgarians followed the retreating Serbs over the border and took Pirot on 27 November.',
      'Austria-Hungary threatened to enter the war, and a ceasefire was signed on 28 November.',
      'The Treaty of Bucharest (3 March 1886) put the border back where it had been. In the same spring the Great Powers accepted that the Bulgarian prince would also govern Eastern Rumelia. The union was saved.',
    ],
    differs: [
      'Three days are pressed into about eleven minutes, and marches are fourteen times faster.',
      'You can see the nights, the rain and the fog of 17 November, but they do not slow the troops or spoil their aim.',
      'Which battalion stood where is only partly known, so many regiment names stand for the whole army.',
    ],
    sources: 'Histories of the Serbo-Bulgarian War; the loss figures are listed in the briefing.',
  },
  campaign1885: {
    losses: [
      'About 550 killed and 4,200 wounded in the whole war.',
      'About 770 killed and 4,600 wounded in the whole war.',
    ],
    after: [
      'The Treaty of Bucharest (3 March 1886) put the border back where it had been.',
      'The Great Powers accepted the union of Bulgaria and Eastern Rumelia in spring 1886.',
      'Prince Alexander, the victor, had angered Russia. Pro-Russian officers overthrew him in August 1886, and he gave up the throne in September.',
    ],
    differs: [
      'The fighting on this map is only a sketch. What it shows is who marched where and when.',
      'The Serbian Timok Army and the siege of Vidin are off the map.',
      'Hunger, cold and worn-out boots slowed the real marches. In the game the men never tire.',
    ],
    sources: 'Histories of the Serbo-Bulgarian War; the figures are listed in the briefing.',
  },
  osowiec: {
    losses: [
      'No reliable total. The companies in the front line were almost wiped out by the gas, and Russian accounts often repeat about 1,600 men gassed in the whole fortress.',
      'Disputed. German records list about 200 casualties. Popular accounts claim far more.',
    ],
    after: [
      'The fortress did not fall that day. The Russians blew it up and left it later in August 1915, because the whole front was falling back.',
      'Vladimir Kotlinsky, who died that evening, was given the Order of St George after his death.',
      'The attack was half forgotten. The name "Attack of the Dead Men" comes from later writing and became popular in Russia in the 21st century.',
    ],
    differs: [
      'The gas in the game kills or it does not. Real chlorine left many men ill for life.',
      'That the Germans ran in panic at the sight of the "dead men" is the popular story. It is certain that their attack failed. How much of that was the counterattack and how much the Russian guns is disputed.',
    ],
    sources: 'S. Khmelkov, Struggle for Osowiec (1939); later Russian and German studies.',
  },
  omaha: {
    losses: [
      'At least 2,400 killed, wounded and missing out of about 34,000 men landed. Newer counts reach 4,700 and more.',
      'About 1,200 killed, wounded and missing in the 352nd Division.',
    ],
    after: [
      'By evening the Americans held a strip of land only about two kilometres deep, much less than planned, but it was enough.',
      'The five landing beaches were joined within a week. More than two million Allied soldiers came to France by the end of August.',
      'Paris was freed on 25 August 1944. Germany surrendered on 8 May 1945.',
      'Above the beach at Colleville lies the American cemetery, with more than 9,000 graves.',
    ],
    differs: [
      'The game ends when the Americans hold Saint-Laurent for a while. The real fight for the villages went on into the night.',
      'Engineers, medics, artillery and most of the ships and boats are left out, and so are the mines on the bluffs.',
      'The tide rose fast that morning and drowned many wounded men. In the game it stays low.',
      'The strongpoints are simplified: a few guns stand for many.',
    ],
    sources: 'US Army, Omaha Beachhead (1945); Joseph Balkoski, Omaha Beach (2004).',
  },
  'desert-sabre': {
    losses: [
      '292 dead in the whole war, about half of them by enemy action, and several hundred wounded.',
      'Very uncertain. Estimates for the whole war run from several thousand to 50,000 dead. More than 80,000 were captured.',
    ],
    after: [
      'Kuwait was free again. The retreating Iraqi army had set more than 600 oil wells on fire, and it took until November 1991 to put them all out.',
      'Uprisings in the south and north of Iraq, which hoped for help from the coalition, were put down by Saddam Hussein\'s army. Tens of thousands were killed.',
      'United Nations sanctions stayed in force for years, and ordinary Iraqis suffered under them. Saddam Hussein ruled until the invasion of 2003.',
    ],
    differs: [
      'One circle is 100 men, so small losses cannot be shown exactly. The coalition loses more men in the game than it really did, and so does Iraq.',
      'The five weeks of bombing before the ground war, in which many Iraqi soldiers died or deserted, are not shown.',
    ],
    sources: 'Coalition figures are official. Iraqi figures are estimates by different authors.',
  },
};
