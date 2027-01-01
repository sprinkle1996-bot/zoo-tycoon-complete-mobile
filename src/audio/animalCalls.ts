import type { AnimalCall } from './SoundManager';

const MATCHES: readonly [AnimalCall, readonly string[]][] = [
  ['screech', ['eagle', 'condor', 'macaw', 'cockatoo', 'lorikeet', 'hornbill', 'toucan', 'peafowl', 'kookaburra', 'pter', 'tapejara', 'dimorphodon', 'quetzal', 'rhamphor', 'secretary', 'terror_bird', 'velociraptor', 'utahraptor', 'deinonychus', 'dilopho', 'oviraptor']],
  ['hoot', ['owl', 'gibbon', 'emu', 'cassowary', 'dodo', 'rhea', 'parasauro', 'corytho', 'lambeo', 'maiasaura']],
  ['howl', ['wolf', 'dingo', 'coyote', 'wild_dog']],
  ['hiss', ['cobra', 'anaconda', 'titanoboa', 'tortoise', 'gharial', 'alligator', 'komodo']],
  ['trumpet', ['elephant', 'mammoth', 'rhino', 'paraceratherium', 'apatosaurus', 'brachiosaurus', 'diplodocus', 'amargasaurus', 'triceratops', 'torosaurus']],
  ['roar', ['lion', 'tiger', 'leopard', 'jaguar', 'cheetah', 'bear', 'lynx', 'ocelot', 'caracal', 'serval', 'wolverine', 'rex', 'saurus', 'smilodon', 'croc', 'deinosuchus', 'yeti', 'dimetrodon', 'devil']],
  ['whistle', ['dolphin', 'orca', 'whale', 'narwhal', 'porpoise', 'manatee', 'dugong', 'beluga', 'capybara']],
  ['squeal', ['chimp', 'monkey', 'macaque', 'gorilla', 'orangutan', 'mandrill', 'baboon', 'lemur', 'seal', 'panda', 'hog', 'babirusa', 'raccoon', 'otter', 'walrus']],
  ['chirp', ['flamingo', 'ostrich', 'penguin', 'puffin', 'ibis', 'crane', 'pelican', 'archaeopteryx', 'microraptor', 'compsognathus', 'meerkat', 'fennec']],
];

/** Which call a species makes when tapped; anything unlisted gives a low grunt. */
export function callForSpecies(speciesId: string): AnimalCall {
  // Sea lions would otherwise match "lion"
  if (speciesId.includes('sea_lion') || speciesId.endsWith('_seal')) return 'squeal';
  for (const [call, words] of MATCHES) {
    if (words.some((w) => speciesId.includes(w))) return call;
  }
  return 'grunt';
}
